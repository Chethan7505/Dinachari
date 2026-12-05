import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  createSupplement,
  SUPPLEMENT_FORM_LABELS,
  SUPPLEMENT_FREQ_LABELS,
  updateSupplement,
  type SupplementFormType,
  type SupplementFrequencyType,
  type SupplementRecord,
} from "../lib/api";
import { parseDecimalInput, todayIsoLocal } from "../lib/format";
import { Button, Chip, NumberField, SelectField, Sheet, TextField } from "./ui";

interface IngredientDraft {
  localId: string;
  name: string;
  amountRaw: string;
  unit: string;
  dailyValueRaw: string;
}

const WEEKDAY_OPTIONS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

const STANDARD_UNITS = ["mg", "mcg", "IU", "g", "ml", "CFU"];
const COMMON_UNITS = [...STANDARD_UNITS, "custom"];

export interface SupplementSheetProps {
  open: boolean;
  onClose: () => void;
  initialSupplement?: SupplementRecord | null;
  onSaved: () => void;
}

export function SupplementSheet({
  open,
  onClose,
  initialSupplement = null,
  onSaved,
}: SupplementSheetProps) {
  const isEditing = Boolean(initialSupplement);

  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [form, setForm] = useState<SupplementFormType>("TABLET");
  const [servingSize, setServingSize] = useState("1 tablet");
  const [startDate, setStartDate] = useState(() => todayIsoLocal());
  const [endDate, setEndDate] = useState("");
  const [servingsRemainingRaw, setServingsRemainingRaw] = useState("");
  const [lowStockThresholdRaw, setLowStockThresholdRaw] = useState("");
  const [linkedGroceryName, setLinkedGroceryName] = useState("");
  const [notes, setNotes] = useState("");
  const [ingredients, setIngredients] = useState<IngredientDraft[]>([]);

  // Initial schedule (when creating)
  const [addSchedule, setAddSchedule] = useState(true);
  const [doseQuantityRaw, setDoseQuantityRaw] = useState("1");
  const [doseUnit, setDoseUnit] = useState("tablet");
  const [frequency, setFrequency] = useState<SupplementFrequencyType>("DAILY");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [scheduledTime, setScheduledTime] = useState("08:00");
  const [reminderEnabled, setReminderEnabled] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (initialSupplement) {
      setName(initialSupplement.name);
      setBrand(initialSupplement.brand ?? "");
      setForm(initialSupplement.form);
      setServingSize(initialSupplement.servingSize);
      setStartDate(initialSupplement.startDate);
      setEndDate(initialSupplement.endDate ?? "");
      setServingsRemainingRaw(
        initialSupplement.servingsRemaining !== null &&
          initialSupplement.servingsRemaining !== undefined
          ? String(initialSupplement.servingsRemaining)
          : ""
      );
      setLowStockThresholdRaw(
        initialSupplement.lowStockThreshold !== null &&
          initialSupplement.lowStockThreshold !== undefined
          ? String(initialSupplement.lowStockThreshold)
          : ""
      );
      setLinkedGroceryName(initialSupplement.linkedGroceryName ?? "");
      setNotes(initialSupplement.notes ?? "");
      setIngredients(
        initialSupplement.ingredients.map((i) => ({
          localId: crypto.randomUUID(),
          name: i.name,
          amountRaw: String(i.amount),
          unit: i.unit,
          dailyValueRaw: i.dailyValuePct !== null ? String(i.dailyValuePct) : "",
        }))
      );
      setAddSchedule(false);
    } else {
      setName("");
      setBrand("");
      setForm("TABLET");
      setServingSize("1 tablet");
      setStartDate(todayIsoLocal());
      setEndDate("");
      setServingsRemainingRaw("");
      setLowStockThresholdRaw("");
      setLinkedGroceryName("");
      setNotes("");
      setIngredients([]);
      setAddSchedule(true);
      setDoseQuantityRaw("1");
      setDoseUnit("tablet");
      setFrequency("DAILY");
      setWeekdays([1, 2, 3, 4, 5]);
      setScheduledTime("08:00");
      setReminderEnabled(true);
    }
  }, [open, initialSupplement]);

  function addIngredientRow() {
    setIngredients((prev) => [
      ...prev,
      { localId: crypto.randomUUID(), name: "", amountRaw: "", unit: "mg", dailyValueRaw: "" },
    ]);
  }

  function updateIngredientRow(localId: string, patch: Partial<IngredientDraft>) {
    setIngredients((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  }

  function removeIngredientRow(localId: string) {
    setIngredients((prev) => prev.filter((r) => r.localId !== localId));
  }

  function toggleWeekday(day: number) {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  async function handleSave() {
    setError(null);
    if (!name.trim()) {
      setError("Supplement name is required.");
      return;
    }

    const parsedIngredients: Array<{
      name: string;
      amount: number;
      unit: string;
      dailyValuePct?: number | null;
    }> = [];

    for (const row of ingredients) {
      if (!row.name.trim()) {
        setError("Enter a name for every ingredient row or remove empty rows.");
        return;
      }
      const amt = parseDecimalInput(row.amountRaw);
      if (amt === null || Number.isNaN(amt) || amt <= 0) {
        setError(`Enter a valid positive amount for ${row.name}.`);
        return;
      }
      const dv = row.dailyValueRaw.trim() ? parseDecimalInput(row.dailyValueRaw) : null;
      if (dv !== null && (Number.isNaN(dv) || dv < 0)) {
        setError(`Invalid % daily value for ${row.name}.`);
        return;
      }
      if (!row.unit.trim()) {
        setError(`Enter a unit for ${row.name}.`);
        return;
      }
      parsedIngredients.push({
        name: row.name.trim(),
        amount: amt,
        unit: row.unit.trim(),
        dailyValuePct: dv,
      });
    }

    let schedulePayload:
      | {
          doseQuantity: number;
          doseUnit: string;
          frequency: SupplementFrequencyType;
          weekdays?: number[];
          scheduledTime?: string;
          reminderEnabled?: boolean;
        }
      | undefined;

    if (!isEditing && addSchedule) {
      const dq = parseDecimalInput(doseQuantityRaw);
      if (dq === null || Number.isNaN(dq) || dq <= 0) {
        setError("Enter a valid positive dose quantity.");
        return;
      }
      schedulePayload = {
        doseQuantity: dq,
        doseUnit: doseUnit.trim() || "serving",
        frequency,
        weekdays: frequency === "WEEKDAYS" || frequency === "CUSTOM" ? weekdays : [],
        scheduledTime,
        reminderEnabled,
      };
    }

    const parsedServingsRem = servingsRemainingRaw.trim()
      ? parseDecimalInput(servingsRemainingRaw)
      : null;
    if (parsedServingsRem !== null && (Number.isNaN(parsedServingsRem) || parsedServingsRem < 0)) {
      setError("Servings remaining must be 0 or greater.");
      return;
    }
    const parsedLowThresh = lowStockThresholdRaw.trim()
      ? parseDecimalInput(lowStockThresholdRaw)
      : null;
    if (parsedLowThresh !== null && (Number.isNaN(parsedLowThresh) || parsedLowThresh < 0)) {
      setError("Low-stock alert threshold must be 0 or greater.");
      return;
    }

    setSaving(true);
    try {
      if (isEditing && initialSupplement) {
        await updateSupplement(initialSupplement.id, {
          name: name.trim(),
          brand: brand.trim() || null,
          form,
          servingSize: servingSize.trim() || "1 serving",
          startDate,
          endDate: endDate || null,
          servingsRemaining: parsedServingsRem,
          lowStockThreshold: parsedLowThresh,
          linkedGroceryName: linkedGroceryName.trim() || null,
          notes: notes.trim() || null,
          ingredients: parsedIngredients,
        });
      } else {
        await createSupplement({
          name: name.trim(),
          brand: brand.trim() || null,
          form,
          servingSize: servingSize.trim() || "1 serving",
          startDate,
          endDate: endDate || null,
          servingsRemaining: parsedServingsRem,
          lowStockThreshold: parsedLowThresh,
          linkedGroceryName: linkedGroceryName.trim() || null,
          notes: notes.trim() || null,
          ingredients: parsedIngredients,
          schedule: schedulePayload,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save supplement");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit supplement" : "Add supplement"}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? "Saving..." : isEditing ? "Save changes" : "Add supplement"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            id="supp-name"
            label="Supplement name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Multivitamin, Vitamin C"
          />
          <TextField
            id="supp-brand"
            label="Brand"
            optional
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="e.g. Brand name"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField
            id="supp-form"
            label="Form"
            value={form}
            onChange={(e) => setForm(e.target.value as SupplementFormType)}
          >
            {(Object.keys(SUPPLEMENT_FORM_LABELS) as SupplementFormType[]).map((f) => (
              <option key={f} value={f}>
                {SUPPLEMENT_FORM_LABELS[f]}
              </option>
            ))}
          </SelectField>
          <TextField
            id="supp-serving"
            label="Serving size"
            value={servingSize}
            onChange={(e) => setServingSize(e.target.value)}
            placeholder="e.g. 1 tablet"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="supp-start" className="block text-sm font-medium">
              Start date
            </label>
            <input
              id="supp-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="supp-end" className="block text-sm font-medium">
              End date <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              id="supp-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            />
          </div>
        </div>

        {/* Composition / Ingredients */}
        <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Composition (per serving)</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Add active vitamins, minerals, or ingredients.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={addIngredientRow}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Ingredient
            </Button>
          </div>

          {ingredients.map((ing) => (
            <div
              key={ing.localId}
              className="space-y-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1">
                  <TextField
                    id={`ing-name-${ing.localId}`}
                    label="Ingredient"
                    value={ing.name}
                    onChange={(e) => updateIngredientRow(ing.localId, { name: e.target.value })}
                    placeholder="e.g. Vitamin C"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeIngredientRow(ing.localId)}
                  aria-label="Remove ingredient"
                  className="mt-7 rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <NumberField
                  id={`ing-amt-${ing.localId}`}
                  label="Amount"
                  value={ing.amountRaw}
                  onValueChange={(v) => updateIngredientRow(ing.localId, { amountRaw: v })}
                  placeholder="500"
                />
                <SelectField
                  id={`ing-unit-${ing.localId}`}
                  label="Unit"
                  value={STANDARD_UNITS.includes(ing.unit) ? ing.unit : "custom"}
                  onChange={(e) =>
                    updateIngredientRow(ing.localId, {
                      unit: e.target.value === "custom" ? "" : e.target.value,
                    })
                  }
                >
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </SelectField>
                <NumberField
                  id={`ing-dv-${ing.localId}`}
                  label="% DV"
                  optional
                  value={ing.dailyValueRaw}
                  onValueChange={(v) => updateIngredientRow(ing.localId, { dailyValueRaw: v })}
                  placeholder="100"
                />
              </div>
              {!STANDARD_UNITS.includes(ing.unit) && (
                <TextField
                  id={`ing-custom-unit-${ing.localId}`}
                  label="Custom unit"
                  value={ing.unit}
                  onChange={(e) => updateIngredientRow(ing.localId, { unit: e.target.value })}
                  placeholder="e.g. drops, capsule, tsp"
                />
              )}
            </div>
          ))}
        </div>

        {/* Initial schedule (create only) */}
        {!isEditing && (
          <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={addSchedule}
                onChange={(e) => setAddSchedule(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Set intake schedule
            </label>

            {addSchedule && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="sched-qty"
                    label="Dose quantity"
                    value={doseQuantityRaw}
                    onValueChange={setDoseQuantityRaw}
                  />
                  <TextField
                    id="sched-unit"
                    label="Dose unit"
                    value={doseUnit}
                    onChange={(e) => setDoseUnit(e.target.value)}
                    placeholder="tablet"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <SelectField
                    id="sched-freq"
                    label="Frequency"
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as SupplementFrequencyType)}
                  >
                    {(Object.keys(SUPPLEMENT_FREQ_LABELS) as SupplementFrequencyType[]).map((f) => (
                      <option key={f} value={f}>
                        {SUPPLEMENT_FREQ_LABELS[f]}
                      </option>
                    ))}
                  </SelectField>
                  <div>
                    <label htmlFor="sched-time" className="block text-sm font-medium">
                      Time
                    </label>
                    <input
                      id="sched-time"
                      type="time"
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                    />
                  </div>
                </div>

                {(frequency === "WEEKDAYS" || frequency === "CUSTOM") && (
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_OPTIONS.map((w) => (
                      <Chip
                        key={w.value}
                        selected={weekdays.includes(w.value)}
                        onClick={() => toggleWeekday(w.value)}
                      >
                        {w.label}
                      </Chip>
                    ))}
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={(e) => setReminderEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Enable in-app schedule reminder
                </label>
              </div>
            )}
          </div>
        )}

        {/* Optional Bottle Refill Countdown */}
        <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
          <div>
            <h3 className="text-sm font-semibold">Bottle refill tracking (optional)</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Automatically counts down when you mark a dose taken and alerts you to reorder.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="supp-servings-remaining"
              label="Servings left"
              optional
              value={servingsRemainingRaw}
              onValueChange={setServingsRemainingRaw}
              placeholder="e.g. 60"
            />
            <NumberField
              id="supp-low-threshold"
              label="Low-stock alert at"
              optional
              value={lowStockThresholdRaw}
              onValueChange={setLowStockThresholdRaw}
              placeholder="e.g. 10"
            />
          </div>
          <TextField
            id="supp-grocery-name"
            label="Grocery list label"
            optional
            value={linkedGroceryName}
            onChange={(e) => setLinkedGroceryName(e.target.value)}
            placeholder="Defaults to supplement name"
          />
        </div>

        <TextField
          id="supp-notes"
          label="Notes"
          optional
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Take with breakfast..."
        />

        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
