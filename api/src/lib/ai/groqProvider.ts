import { parseAiFoodResponse } from "../../domain/aiFood.js";
import type { AppEnv } from "../../env.js";
import { AppError } from "../errors.js";
import type { AiAnalysisResult, AiFoodProvider } from "./types.js";

const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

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

export function createGroqFoodProvider(env: AppEnv): AiFoodProvider {
  const apiKey = env.GROQ_API_KEY?.trim() || "";
  const configuredTextModel = env.GROQ_TEXT_MODEL?.trim() || "";
  const configuredVisionModel = env.GROQ_VISION_MODEL?.trim() || "";

  let cachedModels: { ids: string[]; fetchedAt: number } | null = null;

  async function fetchModels(): Promise<string[]> {
    if (!apiKey) return [];
    const now = Date.now();
    if (cachedModels && now - cachedModels.fetchedAt < 10 * 60 * 1000) {
      return cachedModels.ids;
    }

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
  }

  async function resolveModel(kind: "text" | "vision"): Promise<string> {
    if (kind === "text" && configuredTextModel) return configuredTextModel;
    if (kind === "vision" && configuredVisionModel) return configuredVisionModel;

    const models = await fetchModels();
    if (kind === "vision") {
      const found = models.find((id) => /vision|scout|maverick/i.test(id));
      if (found) return found;
      throw new AppError(
        503,
        "AI_MODEL_NOT_CONFIGURED",
        "GROQ_VISION_MODEL is not configured and no vision model was found on Groq."
      );
    }
    const foundText = models.find((id) => /llama-3\.3|llama-3\.1|mixtral|qwen/i.test(id)) ?? models[0];
    if (foundText) return foundText;
    throw new AppError(
      503,
      "AI_MODEL_NOT_CONFIGURED",
      "GROQ_TEXT_MODEL is not configured and no text model was found on Groq."
    );
  }

  async function callGroqChat(
    model: string,
    messages: unknown[]
  ): Promise<AiAnalysisResult> {
    if (!apiKey) {
      throw new AppError(
        503,
        "AI_NOT_CONFIGURED",
        "AI food estimation is not configured on this server (missing GROQ_API_KEY)."
      );
    }

    let res: Response;
    try {
      res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 700,
          response_format: { type: "json_object" },
          messages,
        }),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new AppError(502, "AI_PROVIDER_UNREACHABLE", "Could not reach AI estimation service.");
    }

    if (res.status === 429) {
      throw new AppError(
        429,
        "AI_PROVIDER_RATE_LIMITED",
        "AI service is temporarily busy. Please try again shortly or log manually."
      );
    }

    if (!res.ok) {
      throw new AppError(
        502,
        "AI_PROVIDER_ERROR",
        `AI estimation failed (provider status ${res.status}). Please log manually.`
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
    listAvailableModels: fetchModels,

    async analyzeFoodText({ text, mealType }) {
      const model = await resolveModel("text");
      const userContent = mealType
        ? `Meal type: ${mealType}\nFood description: ${text}`
        : `Food description: ${text}`;
      return callGroqChat(model, [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ]);
    },

    async analyzeFoodPhoto({ imageBase64, mimeType, notes }) {
      const model = await resolveModel("vision");
      const promptText = notes?.trim()
        ? `Identify the foods and approximate portions in this meal photo. User note: ${notes.trim()}`
        : "Identify the foods and approximate portions in this meal photo.";
      return callGroqChat(model, [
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
