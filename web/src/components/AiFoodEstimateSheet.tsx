import { Camera, Check, Mic, MicOff, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createMeal,
  estimateFoodFromPhoto,
  estimateFoodFromText,
  fetchAiStatus,
  fetchFoods,
  MEAL_TYPE_LABELS,
  updateMeal,
  type AiMatchedItem,
  type AiStatusResponse,
  type FoodListItem,
  type HabitCreditSuggestion,
  type MealType,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import { compressImageToJpegBase64, getSpeechRecognitionCtor } from "../lib/imageUtils";
import { Badge, Button, NumberField, SelectField, Sheet, TextField } from "./ui";

interface EditableAiDraftItem {
  localId: string;
  detectedName: string;
  foodId: string;
  quantityRaw: string;
  unit: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  estimatedKcal: number | null;
  estimatedProteinG: number | null;
}

type Step = "input" | "review" | "habits";
type InputMode = "text" | "photo";

const MEAL_TYPES: MealType[] = [
  "BREAKFAST",
  "LUNCH",
  "DINNER",
  "MORNING_SNACK",
  "EVENING_SNACK",
  "OTHER",
];

export interface AiFoodEstimateSheetProps {
  open: boolean;
  onClose: () => void;
  date: string;
  onSaved: () => Promise<void> | void;
  onFallbackManual: () => void;
}

export function AiFoodEstimateSheet({
  open,
  onClose,
  date,
  onSaved,
  onFallbackManual,
}: AiFoodEstimateSheetProps) {
  const [step, setStep] = useState<Step>("input");
  const [inputMode, setInputMode] = useState<InputMode>("text");

  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [foods, setFoods] = useState<FoodListItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Input state
  const [textInput, setTextInput] = useState("");
  const [mealType, setMealType] = useState<MealType>("LUNCH");
  const [listening, setListening] = useState(false);

  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState<"image/jpeg" | "image/png" | "image/webp">("image/jpeg");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoNotes, setPhotoNotes] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  // Review state
  const [draftItems, setDraftItems] = useState<EditableAiDraftItem[]>([]);
  const [aiNotes, setAiNotes] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Habit confirmation state
  const [savedMealId, setSavedMealId] = useState<string | null>(null);
  const [habitSuggestions, setHabitSuggestions] = useState<HabitCreditSuggestion[]>([]);
  const [selectedHabits, setSelectedHabits] = useState<string[]>([]);

  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const loadInitial = useCallback(async () => {
    setError(null);
    try {
      let foodsLoadFailed = false;
      const [st, fRes] = await Promise.all([
        fetchAiStatus(),
        fetchFoods({ limit: 100 }).catch(() => {
          foodsLoadFailed = true;
          return { foods: [] };
        }),
      ]);
      setStatus(st);
      setFoods(fRes.foods);
      if (foodsLoadFailed) {
        setError("Could not load your food library right now. You can still retry or log manually.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check AI availability");
    }
  }, []);

  useEffect(() => {
    if (open) {
      setStep("input");
      setError(null);
      setDraftItems([]);
      setAiNotes(null);
      setSavedMealId(null);
      setHabitSuggestions([]);
      setSelectedHabits([]);
      setPhotoBase64(null);
      setPhotoPreview(null);
      void loadInitial();
    }
  }, [open, loadInitial]);

  function startVoiceInput() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    setError(null);
    try {
      const recognition = new Ctor();
      recognition.lang = "en-IN";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setListening(true);
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setTextInput((prev) => (prev.trim() ? `${prev.trim()}, ${transcript}` : transcript));
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setError("Voice recognition could not capture audio. Please type instead.");
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognition.start();
    } catch {
      setListening(false);
      setError("Could not start microphone input.");
    }
  }

  async function handlePhotoSelected(file: File | null) {
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageToJpegBase64(file, 1024);
      setPhotoBase64(compressed.base64);
      setPhotoMime(compressed.mimeType);
      setPhotoPreview(compressed.previewDataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image");
    }
  }

  function applyEstimateResult(items: AiMatchedItem[], notes: string | null) {
    setDraftItems(
      items.map((item) => ({
        localId: crypto.randomUUID(),
        detectedName: item.detectedName,
        foodId: item.matchedFoodId ?? "",
        quantityRaw: String(item.quantity),
        unit: item.suggestedUnit || item.unit,
        confidence: item.confidence,
        estimatedKcal: item.estimatedKcal,
        estimatedProteinG: item.estimatedProteinG,
      }))
    );
    setAiNotes(notes);
    setStep("review");
  }

  async function handleAnalyze() {
    setError(null);
    setAnalyzing(true);
    try {
      if (inputMode === "text") {
        if (!textInput.trim()) {
          setError("Please describe what you ate first.");
          setAnalyzing(false);
          return;
        }
        const res = await estimateFoodFromText({ text: textInput.trim(), mealType });
        applyEstimateResult(res.items, res.notes);
      } else {
        if (!photoBase64) {
          setError("Please choose or take a meal photo first.");
          setAnalyzing(false);
          return;
        }
        const res = await estimateFoodFromPhoto({
          imageBase64: photoBase64,
          mimeType: photoMime,
          notes: photoNotes.trim() || undefined,
        });
        // Discard client preview/base64 after analysis
        setPhotoBase64(null);
        applyEstimateResult(res.items, res.notes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI estimation failed");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleConfirmAndSave() {
    setError(null);
    if (draftItems.length === 0) {
      setError("Keep at least one food item to save.");
      return;
    }

    const payloadItems: Array<{ foodId: string; quantity: number; unit: string }> = [];
    for (const d of draftItems) {
      if (!d.foodId) {
        setError(`Please pick a matching food from the library for "${d.detectedName}", or remove it.`);
        return;
      }
      const qty = parseDecimalInput(d.quantityRaw);
      if (qty === null || Number.isNaN(qty) || qty <= 0) {
        setError(`Enter a valid positive quantity for "${d.detectedName}".`);
        return;
      }
      payloadItems.push({
        foodId: d.foodId,
        quantity: qty,
        unit: d.unit.trim() || "g",
      });
    }

    setSaving(true);
    try {
      const res = await createMeal({
        mealType,
        date,
        source: "AI_CONFIRMED",
        notes: aiNotes ? `AI-assisted: ${aiNotes}` : "Logged via AI estimate (user confirmed)",
        clientRequestId: crypto.randomUUID(),
        items: payloadItems,
      });

      const pending = (res.habitCredits ?? []).filter((h) => h.suggested && !h.alreadyDone);
      if (pending.length > 0) {
        setSavedMealId(res.meal.id);
        setHabitSuggestions(pending);
        setSelectedHabits(pending.map((h) => h.habitKey));
        setStep("habits");
      } else {
        await onSaved();
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save meal");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveHabits() {
    if (!savedMealId) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateMeal(savedMealId, { confirmedHabitKeys: selectedHabits });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update habits");
    } finally {
      setSaving(false);
    }
  }

  const aiUnavailable = status !== null && (!status.configured || status.remainingToday <= 0);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        step === "input"
          ? "AI Meal Estimate"
          : step === "review"
            ? "Review & Verify AI Estimate"
            : "Confirm daily habits"
      }
      footer={
        step === "input" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onClose();
                onFallbackManual();
              }}
            >
              Log manually instead
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                onClick={() => void handleAnalyze()}
                disabled={analyzing || aiUnavailable}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {analyzing ? "Analyzing..." : "Estimate items"}
              </Button>
            </div>
          </div>
        ) : step === "review" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => setStep("input")}>
              Back
            </Button>
            <Button onClick={() => void handleConfirmAndSave()} disabled={saving}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {saving ? "Saving..." : "Confirm & Save Meal"}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                void onSaved();
                onClose();
              }}
            >
              Skip
            </Button>
            <Button onClick={() => void handleSaveHabits()} disabled={saving}>
              {saving ? "Saving..." : "Tick selected habits"}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {error && (
          <div role="alert" className="rounded-[var(--radius-control)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {step === "input" && (
          <>
            {status && (
              <div className="flex items-center justify-between rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs">
                <span className="text-[var(--text-secondary)]">
                  {status.configured
                    ? `${status.remainingToday} of ${status.dailyLimit} AI estimates left today`
                    : "AI food estimation is not enabled on this server yet."}
                </span>
                <Badge tone={status.configured && status.remainingToday > 0 ? "accent" : "amber"}>
                  {status.configured ? "Available" : "Unavailable"}
                </Badge>
              </div>
            )}

            {aiUnavailable ? (
              <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] p-4 text-center">
                <p className="text-sm font-medium">
                  {!status?.configured
                    ? "AI food estimation is not configured yet."
                    : "You've reached today's AI estimate limit."}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Core meal logging works offline and without AI.
                </p>
                <Button
                  className="mt-3"
                  onClick={() => {
                    onClose();
                    onFallbackManual();
                  }}
                >
                  Log manually instead
                </Button>
              </div>
            ) : (
              <>
                <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setInputMode("text")}
                    className={`min-h-[36px] rounded-[calc(var(--radius-control)-2px)] px-3 text-xs font-medium ${
                      inputMode === "text"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Text / Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("photo")}
                    className={`min-h-[36px] rounded-[calc(var(--radius-control)-2px)] px-3 text-xs font-medium ${
                      inputMode === "photo"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Photo
                  </button>
                </div>

                <SelectField
                  id="ai-meal-type"
                  label="Meal type"
                  value={mealType}
                  onChange={(e) => setMealType(e.target.value as MealType)}
                >
                  {MEAL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {MEAL_TYPE_LABELS[t]}
                    </option>
                  ))}
                </SelectField>

                {inputMode === "text" ? (
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="ai-food-text" className="text-sm font-medium">
                        Describe your meal
                      </label>
                      {speechSupported && (
                        <Button
                          size="sm"
                          variant="ghost"
                          type="button"
                          onClick={startVoiceInput}
                          disabled={listening}
                        >
                          {listening ? (
                            <MicOff className="h-4 w-4 text-[var(--danger)]" />
                          ) : (
                            <Mic className="h-4 w-4" />
                          )}
                          {listening ? "Listening..." : "Voice"}
                        </Button>
                      )}
                    </div>
                    <textarea
                      id="ai-food-text"
                      rows={3}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder="e.g., 3 idlis, 1 katori sambar, and 2 boiled eggs"
                      className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)]"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)] p-5 text-center">
                      <Camera className="h-6 w-6 text-[var(--text-secondary)]" aria-hidden="true" />
                      <span className="text-xs font-medium">
                        Tap to take or choose a plate photo (compressed on device, never stored)
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => void handlePhotoSelected(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {photoPreview && (
                      <img
                        src={photoPreview}
                        alt="Meal preview"
                        className="max-h-48 w-full rounded-[var(--radius-control)] object-cover"
                      />
                    )}
                    <TextField
                      id="ai-photo-notes"
                      label="Optional note"
                      optional
                      value={photoNotes}
                      onChange={(e) => setPhotoNotes(e.target.value)}
                      placeholder="e.g., homemade paneer bhurji with 2 rotis"
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}

        {step === "review" && (
          <>
            <div className="rounded-[var(--radius-control)] bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber-ink)]">
              <strong>AI estimate — please verify:</strong> Nothing is saved until you confirm. Review matched foods and portions below.
            </div>

            <div className="space-y-3">
              {draftItems.map((item) => (
                <div
                  key={item.localId}
                  className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold">{item.detectedName}</span>
                      <Badge tone={item.confidence === "HIGH" ? "accent" : "amber"}>
                        {item.confidence}
                      </Badge>
                      <Badge tone="neutral">AI estimate</Badge>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftItems((prev) => prev.filter((x) => x.localId !== item.localId))
                      }
                      aria-label={`Remove ${item.detectedName}`}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <SelectField
                    id={`ai-food-${item.localId}`}
                    label="Matched Dinachari food"
                    value={item.foodId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setDraftItems((prev) =>
                        prev.map((x) => (x.localId === item.localId ? { ...x, foodId: nextId } : x))
                      );
                    }}
                  >
                    <option value="">Pick a food from library...</option>
                    {foods.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.basis === "ML" ? "ml" : "g"})
                      </option>
                    ))}
                  </SelectField>

                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      id={`ai-qty-${item.localId}`}
                      label="Quantity"
                      value={item.quantityRaw}
                      onValueChange={(val) =>
                        setDraftItems((prev) =>
                          prev.map((x) => (x.localId === item.localId ? { ...x, quantityRaw: val } : x))
                        )
                      }
                    />
                    <TextField
                      id={`ai-unit-${item.localId}`}
                      label="Unit"
                      value={item.unit}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((x) => (x.localId === item.localId ? { ...x, unit: e.target.value } : x))
                        )
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {step === "habits" && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Meal saved! Tick any matching daily habits you completed:
            </p>
            <div className="space-y-2">
              {habitSuggestions.map((h) => {
                const checked = selectedHabits.includes(h.habitKey);
                return (
                  <label
                    key={h.habitKey}
                    className="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-sm"
                  >
                    <span>{h.label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedHabits((prev) =>
                          checked ? prev.filter((k) => k !== h.habitKey) : [...prev, h.habitKey]
                        )
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
