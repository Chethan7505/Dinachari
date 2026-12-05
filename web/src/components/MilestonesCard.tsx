import { Award, CheckCircle2, Plus, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createMilestone,
  deleteMilestone,
  fetchExercises,
  fetchMilestones,
  updateMilestone,
  type EvaluatedMilestone,
  type ExerciseRecord,
  type MilestoneKind,
  type WeightCheckpointSuggestion,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Badge, Button, Card, NumberField, SelectField, Sheet, Skeleton, TextField } from "./ui";

interface MilestonesCardProps {
  defaultKind?: MilestoneKind;
  filterKind?: MilestoneKind;
}

export function MilestonesCard({ defaultKind = "WEIGHT", filterKind }: MilestonesCardProps) {
  const { tr } = useI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<EvaluatedMilestone[]>([]);
  const [suggestions, setSuggestions] = useState<WeightCheckpointSuggestion[]>([]);
  const [rollingWeight, setRollingWeight] = useState<number | null>(null);
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [kind, setKind] = useState<MilestoneKind>(filterKind ?? defaultKind);
  const [title, setTitle] = useState("");
  const [exerciseId, setExerciseId] = useState("");
  const [targetValue, setTargetValue] = useState("");
  const [unit, setUnit] = useState(defaultKind === "WEIGHT" ? "kg" : "reps");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [msRes, exRes] = await Promise.all([
        fetchMilestones(),
        fetchExercises().catch(() => ({ exercises: [] })),
      ]);
      setMilestones(msRes.milestones);
      setSuggestions(msRes.suggestions);
      setRollingWeight(msRes.rolling7DayWeightKg);
      setExercises(exRes.exercises);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load milestones");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const visibleMilestones = filterKind
    ? milestones.filter((m) => m.kind === filterKind)
    : milestones;

  const visibleSuggestions =
    filterKind === "STRENGTH"
      ? []
      : suggestions.filter(
          (s) => !milestones.some((m) => m.kind === "WEIGHT" && Math.abs(m.targetValue - s.targetValue) < 0.2)
        );

  async function handleSave() {
    setFormError(null);
    const num = Number(targetValue);
    if (!title.trim() || !Number.isFinite(num) || num <= 0) {
      setFormError(
        tr(
          "Enter a title and a positive target value.",
          "ಶೀರ್ಷಿಕೆ ಮತ್ತು ಧನಾತ್ಮಕ ಗುರಿ ಮೌಲ್ಯವನ್ನು ನಮೂದಿಸಿ.",
          "शीर्षक और सकारात्मक लक्ष्य मान दर्ज करें।"
        )
      );
      return;
    }
    setSaving(true);
    try {
      await createMilestone({
        kind,
        title: title.trim(),
        exerciseId: kind === "STRENGTH" && exerciseId ? exerciseId : null,
        targetValue: num,
        unit: unit.trim() || (kind === "WEIGHT" ? "kg" : "reps"),
        startValue: kind === "WEIGHT" ? rollingWeight : null,
      });
      setSheetOpen(false);
      setTitle("");
      setTargetValue("");
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save milestone");
    } finally {
      setSaving(false);
    }
  }

  async function handleAcceptSuggestion(s: WeightCheckpointSuggestion) {
    setSaving(true);
    try {
      await createMilestone({
        kind: "WEIGHT",
        title: s.title,
        targetValue: s.targetValue,
        unit: s.unit,
        startValue: s.startValue,
        notes: s.notes,
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add checkpoint");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAchieved(m: EvaluatedMilestone) {
    try {
      await updateMilestone(m.id, { achieved: !m.achievedAt });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update milestone");
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteMilestone(id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove milestone");
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Award className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            {filterKind === "STRENGTH"
              ? tr("Gentle Strength Milestones", "ಶಕ್ತಿ ಮೈಲಿಗಲ್ಲುಗಳು", "सौम्य स्ट्रेंथ माइलस्टोन")
              : tr("Gentle Progress Milestones", "ಸೌಮ್ಯ ಪ್ರಗತಿ ಮೈಲಿಗಲ್ಲುಗಳು", "सौम्य प्रगति माइलस्टोन")}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {filterKind === "STRENGTH"
              ? tr(
                  "Track steady personal checkpoints like your first 10 push-ups or a new lift target.",
                  "ನಿಮ್ಮ ಮೊದಲ 10 ಪುಶ್-ಅಪ್‌ಗಳು ಅಥವಾ ಹೊಸ ತೂಕದ ಗುರಿಯಂತಹ ಸ್ಥಿರ ಮೈಲಿಗಲ್ಲುಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
                  "अपने पहले 10 पुश-अप्स या नए लिफ्ट लक्ष्य जैसे स्थिर माइलस्टोन ट्रैक करें।"
                )
              : tr(
                  "Small 1–2 kg weight checkpoints evaluated on your 7-day rolling average — never single-day scale noise.",
                  "ದೈನಂದಿನ ಏರಿಳಿತಗಳ ಬದಲು 7 ದಿನಗಳ ಸರಾಸರಿಯಲ್ಲಿ ಲೆಕ್ಕಹಾಕಿದ 1–2 ಕೆಜಿ ಸಣ್ಣ ಗುರಿಗಳು.",
                  "दैनिक उतार-चढ़ाव के बजाय 7-दिन के औसत पर आधारित छोटे 1–2 किग्रा पड़ाव।"
                )}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setKind(filterKind ?? defaultKind);
            setUnit((filterKind ?? defaultKind) === "WEIGHT" ? "kg" : "reps");
            setFormError(null);
            setSheetOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {tr("Add milestone", "ಮೈಲಿಗಲ್ಲು ಸೇರಿಸಿ", "माइलस्टोन जोड़ें")}
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-14 w-full" />
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {visibleMilestones.length === 0 ? (
            <p className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/60 px-3 py-2.5 text-xs text-[var(--text-secondary)]">
              {tr(
                "No milestones yet. Add a small, calm checkpoint to celebrate steady progress.",
                "ಇನ್ನೂ ಯಾವುದೇ ಮೈಲಿಗಲ್ಲುಗಳಿಲ್ಲ. ಸ್ಥಿರ ಪ್ರಗತಿಯನ್ನು ಆಚರಿಸಲು ಸಣ್ಣ ಗುರಿ ಸೇರಿಸಿ.",
                "अभी कोई माइलस्टोन नहीं है। निरंतर प्रगति के लिए एक छोटा शांत लक्ष्य जोड़ें।"
              )}
            </p>
          ) : (
            <ul className="space-y-2">
              {visibleMilestones.map((m) => (
                <li
                  key={m.id}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-[var(--text-primary)]">
                          {m.title}
                        </span>
                        <Badge tone={m.isReachedByData ? "accent" : "neutral"}>
                          {m.isReachedByData
                            ? tr("Reached", "ತಲುಪಿದೆ", "प्राप्त")
                            : `${m.progressPct ?? 0}%`}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {m.exerciseName ? `${m.exerciseName} · ` : ""}
                        {m.statusLabel}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleAchieved(m)}
                        aria-label={tr("Toggle achieved", "ತಲುಪಿದೆ ಎಂದು ಗುರುತಿಸಿ", "प्राप्त चिह्नित करें")}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg transition hover:bg-[var(--bg-surface)] ${
                          m.achievedAt ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(m.id)}
                        aria-label={tr("Remove milestone", "ಮೈಲಿಗಲ್ಲು ತೆಗೆದುಹಾಕಿ", "माइलस्टोन हटाएँ")}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{ width: `${m.progressPct ?? 0}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {visibleSuggestions.length > 0 && (
            <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                {tr(
                  "Suggested gentle checkpoints (7-day avg)",
                  "ಸೂಚಿಸಿದ ಸೌಮ್ಯ ಗುರಿಗಳು (7 ದಿನಗಳ ಸರಾಸರಿ)",
                  "सुझाए गए सौम्य पड़ाव (7-दिन औसत)"
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {visibleSuggestions.map((s) => (
                  <Button
                    key={s.targetValue}
                    size="sm"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => void handleAcceptSuggestion(s)}
                  >
                    + {s.targetValue} kg
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={tr("Add a gentle milestone", "ಸೌಮ್ಯ ಮೈಲಿಗಲ್ಲು ಸೇರಿಸಿ", "सौम्य माइलस्टोन जोड़ें")}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSheetOpen(false)}>
              {tr("Cancel", "ರದ್ದು", "रद्द करें")}
            </Button>
            <Button disabled={saving} onClick={() => void handleSave()}>
              {saving
                ? tr("Saving...", "ಉಳಿಸಲಾಗುತ್ತಿದೆ...", "सहेजा जा रहा है...")
                : tr("Save milestone", "ಮೈಲಿಗಲ್ಲು ಉಳಿಸಿ", "माइलस्टोन सहेजें")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {!filterKind && (
            <SelectField
              id="milestone-kind"
              label={tr("Type", "ವಿಧ", "प्रकार")}
              value={kind}
              onChange={(e) => {
                const next = e.target.value as MilestoneKind;
                setKind(next);
                setUnit(next === "WEIGHT" ? "kg" : "reps");
              }}
            >
              <option value="WEIGHT">
                {tr("Weight (7-day rolling avg)", "ತೂಕ (7 ದಿನಗಳ ಸರಾಸರಿ)", "वज़न (7-दिन औसत)")}
              </option>
              <option value="STRENGTH">
                {tr("Strength / Exercise PR", "ಶಕ್ತಿ / ವ್ಯಾಯಾಮ PR", "स्ट्रेंथ / व्यायाम PR")}
              </option>
            </SelectField>
          )}

          <TextField
            id="milestone-title"
            label={tr("Milestone title", "ಮೈಲಿಗಲ್ಲು ಶೀರ್ಷಿಕೆ", "माइलस्टोन शीर्षक")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === "WEIGHT"
                ? tr("e.g. Reach 62 kg (7-day avg)", "ಉದಾ. 62 ಕೆಜಿ ತಲುಪುವುದು", "उदा. 62 किग्रा तक पहुँचना")
                : tr("e.g. First 15 push-ups", "ಉದಾ. ಮೊದಲ 15 ಪುಶ್-ಅಪ್‌ಗಳು", "उदा. पहले 15 पुश-अप्स")
            }
          />

          {kind === "STRENGTH" && exercises.length > 0 && (
            <SelectField
              id="milestone-exercise"
              label={tr("Linked exercise", "ಸಂಬಂಧಿತ ವ್ಯಾಯಾಮ", "संबंधित व्यायाम")}
              optional
              value={exerciseId}
              onChange={(e) => setExerciseId(e.target.value)}
            >
              <option value="">
                {tr("Optional — track automatically from logged sets", "ಐಚ್ಛಿಕ — ಸೆಟ್‌ಗಳಿಂದ ಸ್ವಯಂ ಟ್ರ್ಯಾಕ್", "वैकल्पिक — लॉग किए गए सेट से ऑटो-ट्रैक")}
              </option>
              {exercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </SelectField>
          )}

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="milestone-target"
              label={tr("Target value", "ಗುರಿ ಮೌಲ್ಯ", "लक्ष्य मान")}
              value={targetValue}
              onValueChange={setTargetValue}
              placeholder={kind === "WEIGHT" ? "62" : "15"}
            />
            <SelectField
              id="milestone-unit"
              label={tr("Unit", "ಘಟಕ", "इकाई")}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              <option value="kg">kg</option>
              <option value="reps">{tr("reps", "ರೆಪ್ಸ್", "रेप्स")}</option>
              <option value="min">{tr("minutes", "ನಿಮಿಷ", "मिनट")}</option>
            </SelectField>
          </div>

          {formError && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {formError}
            </p>
          )}
        </div>
      </Sheet>
    </Card>
  );
}
