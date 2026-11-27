import { parseAiFoodResponse } from "../../domain/aiFood.js";
import type { AppEnv } from "../../env.js";
import { AppError } from "../errors.js";
import type { AiAnalysisResult, AiFoodProvider } from "./types.js";

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const MODELS_CACHE_TTL_MS = 15 * 60 * 1000;

const SYSTEM_PROMPT = `You are a nutrition logging assistant for an Indian & international food tracker.
Extract the food items and approximate portions from the user's input.
Respond ONLY with valid JSON matching this exact schema (no markdown, no prose):
{
  "items": [
    {
      "name": "string (common food name, e.g. Idli, Sambar, Boiled Egg)",
      "quantity": number (positive, e.g. 3, 1, 150),
      "unit": "string (e.g. piece, katori, cup, g, ml, tbsp, slice)",
      "confidence": "HIGH" | "MEDIUM" | "LOW",
      "estimatedKcal": number | null,
      "estimatedProteinG": number | null,
      "notes": "string | null"
    }
  ],
  "notes": "string | null"
}
Rules:
- Never give medical advice or health judgments.
- Be conservative with portion estimates when uncertain and use MEDIUM or LOW confidence.`;

function isNonChatModel(id: string): boolean {
  return /whisper|tts|orpheus|guard|safeguard|embed/i.test(id);
}

function pickTextModelFromList(models: string[]): string | null {
  const chatModels = models.filter((id) => !isNonChatModel(id));
  return (
    chatModels.find((id) => /llama-3\.3-70b/i.test(id)) ??
    chatModels.find((id) => /llama-3\.1|llama-3|qwen|mixtral/i.test(id)) ??
    chatModels[0] ??
    null
  );
}

function pickVisionModelFromList(models: string[]): string | null {
  const chatModels = models.filter((id) => !isNonChatModel(id));
  return (
    chatModels.find((id) => /llama-4-scout|llama-4-maverick|vision/i.test(id)) ??
    null
  );
}

export function createGroqFoodProvider(env: AppEnv): AiFoodProvider {
  const apiKey = env.GROQ_API_KEY?.trim() || "";
  const configuredTextModel = env.GROQ_TEXT_MODEL?.trim() || "";
  const configuredVisionModel = env.GROQ_VISION_MODEL?.trim() || "";

  let cachedModels: { ids: string[]; fetchedAt: number } | null = null;

  async function fetchModels(forceRefresh = false): Promise<string[]> {
    if (!apiKey) return [];
    const now = Date.now();
    if (!forceRefresh && cachedModels && now - cachedModels.fetchedAt < MODELS_CACHE_TTL_MS) {
      return cachedModels.ids;
    }

    try {
      const res = await fetch(`${GROQ_BASE_URL}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return cachedModels?.ids ?? [];
      }
      const json = (await res.json()) as { data?: Array<{ id?: string }> };
      const ids = (json.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
      cachedModels = { ids, fetchedAt: now };
      return ids;
    } catch {
      return cachedModels?.ids ?? [];
    }
  }

  async function resolveModel(kind: "text" | "vision", forceDiscover = false): Promise<string> {
    if (!forceDiscover) {
      if (kind === "text" && configuredTextModel) return configuredTextModel;
      if (kind === "vision" && configuredVisionModel) return configuredVisionModel;
    }

    const models = await fetchModels(forceDiscover);
    if (kind === "vision") {
      const found = pickVisionModelFromList(models);
      if (found) return found;
      throw new AppError(
        503,
        "AI_VISION_UNAVAILABLE",
        "No active vision model available on your Groq key; use text/voice or manual entry."
      );
    }

    const foundText = pickTextModelFromList(models);
    if (foundText) return foundText;
    throw new AppError(
      503,
      "AI_MODEL_NOT_CONFIGURED",
      "No active text model available on your Groq key; please log manually."
    );
  }

  async function postGroqChat(
    model: string,
    messages: unknown[],
    isVision: boolean
  ): Promise<Response> {
    const payload: Record<string, unknown> = {
      model,
      temperature: 0.1,
      max_tokens: 700,
      messages,
    };
    if (!isVision) {
      payload["response_format"] = { type: "json_object" };
    }

    return fetch(`${GROQ_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
  }

  async function callGroqChat(
    kind: "text" | "vision",
    messages: unknown[]
  ): Promise<AiAnalysisResult> {
    if (!apiKey) {
      throw new AppError(
        503,
        "AI_NOT_CONFIGURED",
        "AI food estimation is not configured on this server (missing GROQ_API_KEY)."
      );
    }

    let model = await resolveModel(kind, false);
    let res: Response;
    try {
      res = await postGroqChat(model, messages, kind === "vision");
    } catch {
      throw new AppError(502, "AI_PROVIDER_UNREACHABLE", "Could not reach AI estimation service.");
    }

    // If Groq returns 404 (stale/deprecated/unavailable model), discover active models & retry once.
    if (res.status === 404) {
      const errBody = (await res.json().catch(() => null)) as {
        error?: { code?: string; type?: string };
      } | null;
      console.warn(
        `Groq ${kind} model "${model}" returned 404 (${errBody?.error?.code ?? errBody?.error?.type ?? "model_not_found"}); refreshing /models list.`
      );
      const fallbackModel = await resolveModel(kind, true);
      if (fallbackModel !== model) {
        model = fallbackModel;
        try {
          res = await postGroqChat(model, messages, kind === "vision");
        } catch {
          throw new AppError(502, "AI_PROVIDER_UNREACHABLE", "Could not reach AI estimation service.");
        }
      }
    }

    if (res.status === 429) {
      throw new AppError(
        429,
        "AI_PROVIDER_RATE_LIMITED",
        "AI service is temporarily busy. Please try again shortly or log manually."
      );
    }

    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as {
        error?: { code?: string; type?: string; message?: string };
      } | null;
      const errCode = errBody?.error?.code ?? errBody?.error?.type ?? `HTTP_${res.status}`;
      console.error(`Groq API error (${errCode}) for ${kind} model "${model}"`);

      if (res.status === 404 && kind === "vision") {
        throw new AppError(
          503,
          "AI_VISION_UNAVAILABLE",
          "No active vision model available on your Groq key; use text/voice or manual entry."
        );
      }

      throw new AppError(
        502,
        "AI_PROVIDER_ERROR",
        `AI estimation failed (${errCode}). Please log manually.`
      );
    }

    const body = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = body.choices?.[0]?.message?.content ?? "";
    const parsed = parseAiFoodResponse(content);

    return {
      provider: "groq",
      model,
      items: parsed.items,
      rawNotes: parsed.notes ?? null,
    };
  }

  return {
    providerName: "groq",
    isConfigured: () => Boolean(apiKey),
    getTextModel: () => configuredTextModel || "auto",
    getVisionModel: () => configuredVisionModel || "auto",
    listAvailableModels: () => fetchModels(false),

    async resolveActiveModels() {
      if (!apiKey) return { textModel: null, visionModel: null };
      const models = await fetchModels(false);
      const textModel =
        (configuredTextModel && (models.length === 0 || models.includes(configuredTextModel))
          ? configuredTextModel
          : pickTextModelFromList(models)) ?? null;
      const visionModel =
        (configuredVisionModel && (models.length === 0 || models.includes(configuredVisionModel))
          ? configuredVisionModel
          : pickVisionModelFromList(models)) ?? null;
      return { textModel, visionModel };
    },

    async analyzeFoodText({ text, mealType }) {
      const userContent = mealType
        ? `Meal type: ${mealType}\nFood description: ${text}`
        : `Food description: ${text}`;
      return callGroqChat("text", [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ]);
    },

    async analyzeFoodPhoto({ imageBase64, mimeType, notes }) {
      const promptText = notes?.trim()
        ? `Identify the foods and approximate portions in this meal photo. User note: ${notes.trim()}`
        : "Identify the foods and approximate portions in this meal photo.";
      return callGroqChat("vision", [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: promptText },
            {
              type: "image_url",
              image_url: { url: `data:${mimeType};base64,${imageBase64}` },
            },
          ],
        },
      ]);
    },
  };
}
