import { Activity, Moon, Play, Plus, Scale, Smile, Square, Sun, Trash2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ActivityTabPanel } from "../components/ActivityTabPanel";
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmSheet,
  EmptyState,
  NumberField,
  Skeleton,
  TextField,
} from "../components/ui";

import type { MeasurementMetricKey } from "../components/charts/HealthCharts";

const LazyWeightTrendChart = lazy(() =>
  import("../components/charts/HealthCharts").then((m) => ({ default: m.WeightTrendChart }))
);
const LazySleepDurationChart = lazy(() =>
  import("../components/charts/HealthCharts").then((m) => ({ default: m.SleepDurationChart }))
);
const LazyMeasurementTrendChart = lazy(() =>
  import("../components/charts/HealthCharts").then((m) => ({ default: m.MeasurementTrendChart }))
);
import {
  CHECKIN_APPETITE_LABELS,
  CHECKIN_ENERGY_LABELS,
  CHECKIN_WELLNESS_LABELS,
  createMeasurement,
  createOutdoor,
  createSleep,
  createWeight,
  deleteMeasurement,
  deleteOutdoor,
  deleteSleep,
  deleteWeight,
  fetchCheckin,
  fetchMeasurements,
  fetchOutdoor,
  fetchSleep,
  fetchWeight,
  SLEEP_QUALITY_LABELS,
  TIME_OF_DAY_LABELS,
  updateTarget,
  upsertCheckin,
  type BodyMeasurementRecord,
  type CheckinResponse,
  type OutdoorResponse,
  type SleepResponse,
  type TimeOfDay,
  type WeightResponse,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";

type HealthTab = "body" | "sleep" | "outdoor" | "checkin" | "activity";

const OUTDOOR_TIMER_KEY = "dinachari_outdoor_timer_start";

function toLocalDateTimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDurationMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function ScaleSelector({
  label,
  labels,
  value,
  onChange,
}: {
  label: string;
  labels: Record<number, string>;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs font-medium text-[var(--accent-ink)]">
          {value}/5 · {labels[value]}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            onClick={() => onChange(n)}
            className={`min-h-[44px] rounded-[var(--radius-control)] border text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              value === n
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
        <span>1: {labels[1]}</span>
        <span>3: {labels[3]}</span>
        <span>5: {labels[5]}</span>
      </div>
    </div>
  );
}

export function HealthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get("tab") as HealthTab) || "body";
  const [tab, setTab] = useState<HealthTab>(
    ["body", "sleep", "outdoor", "checkin", "activity"].includes(initialTab) ? initialTab : "body"
  );

  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function selectTab(next: HealthTab) {
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeletingItem(true);
    setDeleteError(null);
    try {
      await pendingDelete.action();
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete entry");
    } finally {
      setDeletingItem(false);
    }
  }

  // ── Body state ──
  const [weightData, setWeightData] = useState<WeightResponse | null>(null);
  const [measurements, setMeasurements] = useState<BodyMeasurementRecord[]>([]);
  const [bodyLoading, setBodyLoading] = useState(true);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [weightInput, setWeightInput] = useState("");
  const [weightWhen, setWeightWhen] = useState(() => toLocalDateTimeInputValue(new Date()));
  const [weightNotes, setWeightNotes] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);

  const [showMeasureForm, setShowMeasureForm] = useState(false);
  const [waistInput, setWaistInput] = useState("");
  const [chestInput, setChestInput] = useState("");
  const [armInput, setArmInput] = useState("");
  const [thighInput, setThighInput] = useState("");
  const [savingMeasure, setSavingMeasure] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<MeasurementMetricKey>("waistCm");

  // ── Sleep state ──
  const [sleepData, setSleepData] = useState<SleepResponse | null>(null);
  const [sleepLoading, setSleepLoading] = useState(true);
  const [sleepError, setSleepError] = useState<string | null>(null);
  const [sleepStartInput, setSleepStartInput] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    d.setHours(23, 0, 0, 0);
    return toLocalDateTimeInputValue(d);
  });
  const [wakeAtInput, setWakeAtInput] = useState(() => {
    const d = new Date();
    d.setHours(7, 0, 0, 0);
    return toLocalDateTimeInputValue(d);
  });
  const [sleepQuality, setSleepQuality] = useState<number | null>(null);
  const [deviceScoreInput, setDeviceScoreInput] = useState("");
  const [sleepNotes, setSleepNotes] = useState("");
  const [savingSleep, setSavingSleep] = useState(false);
  const [sleepGoalHoursInput, setSleepGoalHoursInput] = useState("");
  const [savingSleepGoal, setSavingSleepGoal] = useState(false);

  // ── Outdoor state ──
  const [outdoorData, setOutdoorData] = useState<OutdoorResponse | null>(null);
  const [outdoorLoading, setOutdoorLoading] = useState(true);
  const [outdoorError, setOutdoorError] = useState<string | null>(null);
  const [outdoorTimeOfDay, setOutdoorTimeOfDay] = useState<TimeOfDay>("MORNING");
  const [timerStartMs, setTimerStartMs] = useState<number | null>(() => {
    const raw = localStorage.getItem(OUTDOOR_TIMER_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  });
  const [timerElapsedSec, setTimerElapsedSec] = useState(0);
  const [savingOutdoor, setSavingOutdoor] = useState(false);

  // ── Check-in state ──
  const [checkinData, setCheckinData] = useState<CheckinResponse | null>(null);
  const [checkinLoading, setCheckinLoading] = useState(true);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [energy, setEnergy] = useState(3);
  const [appetite, setAppetite] = useState(3);
  const [wellness, setWellness] = useState(3);
  const [checkinNotes, setCheckinNotes] = useState("");
  const [savingCheckin, setSavingCheckin] = useState(false);
  const [checkinSavedMsg, setCheckinSavedMsg] = useState<string | null>(null);

  const loadBody = useCallback(async () => {
    setBodyLoading(true);
    setBodyError(null);
    try {
      const [wRes, mRes] = await Promise.all([fetchWeight(), fetchMeasurements()]);
      setWeightData(wRes);
      setMeasurements(mRes.entries);
    } catch (err) {
      setBodyError(err instanceof Error ? err.message : "Could not load body data");
    } finally {
      setBodyLoading(false);
    }
  }, []);

  const loadSleep = useCallback(async () => {
    setSleepLoading(true);
    setSleepError(null);
    try {
      const res = await fetchSleep();
      setSleepData(res);
      if (res.sleepTargetMinutes) {
        setSleepGoalHoursInput(String(Number((res.sleepTargetMinutes / 60).toFixed(1))));
      }
    } catch (err) {
      setSleepError(err instanceof Error ? err.message : "Could not load sleep data");
    } finally {
      setSleepLoading(false);
    }
  }, []);

  const loadOutdoor = useCallback(async () => {
    setOutdoorLoading(true);
    setOutdoorError(null);
    try {
      const res = await fetchOutdoor();
      setOutdoorData(res);
    } catch (err) {
      setOutdoorError(err instanceof Error ? err.message : "Could not load outdoor entries");
    } finally {
      setOutdoorLoading(false);
    }
  }, []);

  const loadCheckin = useCallback(async () => {
    setCheckinLoading(true);
    setCheckinError(null);
    try {
      const res = await fetchCheckin();
      setCheckinData(res);
      if (res.checkin) {
        setEnergy(res.checkin.energy);
        setAppetite(res.checkin.appetite);
        setWellness(res.checkin.wellness);
        setCheckinNotes(res.checkin.notes ?? "");
      }
    } catch (err) {
      setCheckinError(err instanceof Error ? err.message : "Could not load check-in");
    } finally {
      setCheckinLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "body") void loadBody();
    else if (tab === "sleep") void loadSleep();
    else if (tab === "outdoor") void loadOutdoor();
    else if (tab === "checkin") void loadCheckin();
  }, [tab, loadBody, loadSleep, loadOutdoor, loadCheckin]);

  // Outdoor timer tick
  useEffect(() => {
    if (!timerStartMs) {
      setTimerElapsedSec(0);
      return;
    }
    const update = () => setTimerElapsedSec(Math.max(0, Math.floor((Date.now() - timerStartMs) / 1000)));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [timerStartMs]);

  async function handleAddWeight() {
    setBodyError(null);
    const val = parseDecimalInput(weightInput);
    if (val === null || Number.isNaN(val) || val < 20 || val > 300) {
      setBodyError("Enter a weight between 20 and 300 kg.");
      return;
    }
    setSavingWeight(true);
    try {
      const dt = weightWhen ? new Date(weightWhen) : new Date();
      await createWeight({
        weightKg: val,
        measuredAt: dt.toISOString(),
        notes: weightNotes.trim() || null,
        clientRequestId: crypto.randomUUID(),
      });
      setWeightInput("");
      setWeightNotes("");
      await loadBody();
    } catch (err) {
      setBodyError(err instanceof Error ? err.message : "Could not save weight");
    } finally {
      setSavingWeight(false);
    }
  }

  async function handleSaveMeasurement() {
    setBodyError(null);
    const waistCm = parseDecimalInput(waistInput);
    const chestCm = parseDecimalInput(chestInput);
    const armCm = parseDecimalInput(armInput);
    const thighCm = parseDecimalInput(thighInput);
    if (
      [waistCm, chestCm, armCm, thighCm].some((v) => Number.isNaN(v)) ||
      (waistCm == null && chestCm == null && armCm == null && thighCm == null)
    ) {
      setBodyError("Enter at least one valid measurement in cm.");
      return;
    }
    setSavingMeasure(true);
    try {
      await createMeasurement({
        waistCm,
        chestCm,
        armCm,
        thighCm,
        clientRequestId: crypto.randomUUID(),
      });
      setWaistInput("");
      setChestInput("");
      setArmInput("");
      setThighInput("");
      setShowMeasureForm(false);
      await loadBody();
    } catch (err) {
      setBodyError(err instanceof Error ? err.message : "Could not save measurement");
    } finally {
      setSavingMeasure(false);
    }
  }

  const calculatedSleepMinutes = useMemo(() => {
    const s = new Date(sleepStartInput);
    const w = new Date(wakeAtInput);
    if (Number.isNaN(s.getTime()) || Number.isNaN(w.getTime())) return null;
    const diff = Math.round((w.getTime() - s.getTime()) / 60000);
    return diff > 0 && diff < 1440 ? diff : null;
  }, [sleepStartInput, wakeAtInput]);

  async function handleAddSleep() {
    setSleepError(null);
    if (!calculatedSleepMinutes) {
      setSleepError("Wake time must be after sleep start and under 24 hours.");
      return;
    }
    const devScore = deviceScoreInput.trim() ? Number(deviceScoreInput.trim()) : null;
    if (devScore !== null && (!Number.isInteger(devScore) || devScore < 0 || devScore > 100)) {
      setSleepError("Device wellness score must be a whole number from 0 to 100.");
      return;
    }
    setSavingSleep(true);
    try {
      await createSleep({
        sleepStart: new Date(sleepStartInput).toISOString(),
        wakeAt: new Date(wakeAtInput).toISOString(),
        selfQuality: sleepQuality,
        deviceScore: devScore,
        notes: sleepNotes.trim() || null,
        clientRequestId: crypto.randomUUID(),
      });
      setSleepQuality(null);
      setDeviceScoreInput("");
      setSleepNotes("");
      await loadSleep();
    } catch (err) {
      setSleepError(err instanceof Error ? err.message : "Could not log sleep");
    } finally {
      setSavingSleep(false);
    }
  }

  async function handleSaveSleepGoal() {
    const hrs = parseDecimalInput(sleepGoalHoursInput);
    if (hrs === null || Number.isNaN(hrs) || hrs < 3 || hrs > 14) {
      setSleepError("Enter a sleep goal between 3 and 14 hours.");
      return;
    }
    setSavingSleepGoal(true);
    try {
      await updateTarget("SLEEP_DURATION_MIN", {
        value: Math.round(hrs * 60),
        unit: "min",
        note: "User-set sleep duration goal",
      });
      await loadSleep();
    } catch (err) {
      setSleepError(err instanceof Error ? err.message : "Could not save sleep goal");
    } finally {
      setSavingSleepGoal(false);
    }
  }

  async function handleQuickOutdoor(minutes: number) {
    setOutdoorError(null);
    setSavingOutdoor(true);
    try {
      await createOutdoor({
        minutes,
        timeOfDay: outdoorTimeOfDay,
        clientRequestId: crypto.randomUUID(),
      });
      await loadOutdoor();
    } catch (err) {
      setOutdoorError(err instanceof Error ? err.message : "Could not log outdoor time");
    } finally {
      setSavingOutdoor(false);
    }
  }

  function handleStartOutdoorTimer() {
    const now = Date.now();
    localStorage.setItem(OUTDOOR_TIMER_KEY, String(now));
    setTimerStartMs(now);
  }

  async function handleStopOutdoorTimer() {
    if (!timerStartMs) return;
    const mins = Math.max(1, Math.min(720, Math.round((Date.now() - timerStartMs) / 60000)));
    localStorage.removeItem(OUTDOOR_TIMER_KEY);
    setTimerStartMs(null);
    await handleQuickOutdoor(mins);
  }

  async function handleSaveCheckin() {
    setCheckinError(null);
    setCheckinSavedMsg(null);
    setSavingCheckin(true);
    try {
      await upsertCheckin({
        energy,
        appetite,
        wellness,
        notes: checkinNotes.trim() || null,
      });
      setCheckinSavedMsg("Saved today's check-in.");
      await loadCheckin();
    } catch (err) {
      setCheckinError(err instanceof Error ? err.message : "Could not save check-in");
    } finally {
      setSavingCheckin(false);
    }
  }

  const weightChartData = useMemo(() => {
    if (!weightData) return [];
    const weekMap = new Map(weightData.stats.weeklyAverages.map((w) => [w.weekStart, w.avgKg]));
    return [...weightData.entries]
      .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
      .map((e) => {
        // Find Monday of e.logDate
        const d = new Date(`${e.logDate}T00:00:00.000Z`);
        const day = d.getUTCDay();
        const diff = day === 0 ? -6 : 1 - day;
        d.setUTCDate(d.getUTCDate() + diff);
        const mon = d.toISOString().slice(0, 10);
        return {
          date: e.logDate.slice(5),
          weightKg: e.weightKg,
          weeklyAvgKg: weekMap.get(mon) ?? null,
        };
      });
  }, [weightData]);

  const measurementChartData = useMemo(() => {
    return [...measurements]
      .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
      .map((m) => ({
        date: m.logDate.slice(5),
        fullDate: m.logDate,
        waistCm: m.waistCm,
        chestCm: m.chestCm,
        armCm: m.armCm,
        thighCm: m.thighCm,
      }));
  }, [measurements]);

  const availableMeasurementMetrics = useMemo(() => {
    const keys: Array<{ key: MeasurementMetricKey; label: string }> = [
      { key: "waistCm", label: "Waist" },
      { key: "chestCm", label: "Chest" },
      { key: "armCm", label: "Arm" },
      { key: "thighCm", label: "Thigh" },
    ];
    return keys.filter((k) => measurementChartData.filter((d) => d[k.key] !== null).length >= 2);
  }, [measurementChartData]);

  const activeMeasurementMetric: MeasurementMetricKey = useMemo(() => {
    if (availableMeasurementMetrics.some((m) => m.key === selectedMetric)) {
      return selectedMetric;
    }
    return availableMeasurementMetrics[0]?.key ?? "waistCm";
  }, [availableMeasurementMetrics, selectedMetric]);

  const activeMetricSummary = useMemo(() => {
    const pts = measurementChartData.filter((d) => d[activeMeasurementMetric] !== null);
    if (pts.length < 2) return null;
    const first = pts[0]!;
    const latest = pts[pts.length - 1]!;
    const firstVal = first[activeMeasurementMetric]!;
    const latestVal = latest[activeMeasurementMetric]!;
    const diff = Number((latestVal - firstVal).toFixed(1));
    return {
      firstDate: first.fullDate,
      latestDate: latest.fullDate,
      firstVal,
      latestVal,
      diff,
    };
  }, [measurementChartData, activeMeasurementMetric]);

  const sleepChartData = useMemo(() => {
    if (!sleepData) return [];
    const totalsByDate = new Map<string, number>();
    for (const e of sleepData.entries) {
      totalsByDate.set(e.logDate, (totalsByDate.get(e.logDate) ?? 0) + e.durationMinutes);
    }
    return Array.from(totalsByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([logDate, totalMinutes]) => ({
        date: logDate.slice(5),
        hours: Number((totalMinutes / 60).toFixed(2)),
      }));
  }, [sleepData]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Health</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Track body weight, sleep, outdoor time, and daily check-ins.
        </p>
      </div>

      {/* Tab switcher */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Health sections">
        {(
          [
            { id: "body", label: "Body", icon: Scale },
            { id: "sleep", label: "Sleep", icon: Moon },
            { id: "outdoor", label: "Outdoor", icon: Sun },
            { id: "checkin", label: "Check-in", icon: Smile },
            { id: "activity", label: "Activity", icon: Activity },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(t.id)}
              className={`flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm font-medium transition ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── BODY TAB ── */}
      {tab === "body" && (
        <div className="space-y-5">
          {bodyLoading && !weightData ? (
            <div className="space-y-3">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-56 w-full" />
            </div>
          ) : (
            <>
              <Card>
                <h2 className="text-base font-semibold">Log weight</h2>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <NumberField
                    id="weight-kg-input"
                    label="Weight"
                    unit="kg"
                    value={weightInput}
                    onValueChange={setWeightInput}
                    placeholder="e.g. 65.0"
                  />
                  <div>
                    <label htmlFor="weight-dt" className="block text-sm font-medium">
                      Date &amp; time
                    </label>
                    <input
                      id="weight-dt"
                      type="datetime-local"
                      value={weightWhen}
                      onChange={(e) => setWeightWhen(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="mt-3">
                  <TextField
                    id="weight-notes"
                    label="Notes"
                    optional
                    value={weightNotes}
                    onChange={(e) => setWeightNotes(e.target.value)}
                    placeholder="Morning fasted, after workout..."
                  />
                </div>
                {bodyError && (
                  <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
                    {bodyError}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap justify-between gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowMeasureForm((s) => !s)}
                  >
                    {showMeasureForm ? "Hide measurements" : "Add body measurements"}
                  </Button>
                  <Button onClick={() => void handleAddWeight()} disabled={savingWeight}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {savingWeight ? "Saving..." : "Log weight"}
                  </Button>
                </div>
              </Card>

              {showMeasureForm && (
                <Card>
                  <h2 className="text-base font-semibold">Optional measurements (cm)</h2>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <NumberField id="m-waist" label="Waist" unit="cm" placeholder="e.g. 80" value={waistInput} onValueChange={setWaistInput} />
                    <NumberField id="m-chest" label="Chest" unit="cm" placeholder="e.g. 95" value={chestInput} onValueChange={setChestInput} />
                    <NumberField id="m-arm" label="Arm" unit="cm" placeholder="e.g. 32" value={armInput} onValueChange={setArmInput} />
                    <NumberField id="m-thigh" label="Thigh" unit="cm" placeholder="e.g. 54" value={thighInput} onValueChange={setThighInput} />
                  </div>
                  <div className="mt-3 flex justify-end">
                    <Button size="sm" onClick={() => void handleSaveMeasurement()} disabled={savingMeasure}>
                      {savingMeasure ? "Saving..." : "Save measurements"}
                    </Button>
                  </div>
                </Card>
              )}

              {weightData && (
                <>
                  {/* Stat cards */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">Weekly average</div>
                      <div className="mt-1 text-lg font-semibold">
                        {weightData.stats.currentWeekAvgKg !== null
                          ? `${weightData.stats.currentWeekAvgKg} kg`
                          : "—"}
                      </div>
                    </Card>
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">vs last week</div>
                      <div className="mt-1 text-lg font-semibold">
                        {weightData.stats.changeFromPreviousWeekKg !== null
                          ? `${weightData.stats.changeFromPreviousWeekKg > 0 ? "+" : ""}${weightData.stats.changeFromPreviousWeekKg} kg`
                          : "—"}
                      </div>
                    </Card>
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">From target</div>
                      <div className="mt-1 text-lg font-semibold">
                        {weightData.stats.distanceFromTargetKg !== null
                          ? `${weightData.stats.distanceFromTargetKg > 0 ? "+" : ""}${weightData.stats.distanceFromTargetKg} kg`
                          : "No target"}
                      </div>
                    </Card>
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">BMI (estimate)</div>
                      <div className="mt-1 text-lg font-semibold">
                        {weightData.stats.bmi ? weightData.stats.bmi.bmi : "—"}
                      </div>
                      {weightData.stats.bmi?.label && (
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {weightData.stats.bmi.label}
                        </div>
                      )}
                    </Card>
                  </div>

                  {weightData.weightCheckpoints && (
                    <Card padding="sm" className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold">
                          Gentle stepping stones
                        </h3>
                        {weightData.weightCheckpoints.nextCheckpointKg !== null ? (
                          <Badge tone="accent">
                            Next: {weightData.weightCheckpoints.nextCheckpointKg.toFixed(1)} kg
                          </Badge>
                        ) : weightData.weightCheckpoints.mode === "NO_TARGET" &&
                          weightData.targetWeightKg === null ? (
                          <Link
                            to="/settings"
                            className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
                          >
                            Set target →
                          </Link>
                        ) : null}
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {weightData.weightCheckpoints.note}
                      </p>
                      {weightData.weightCheckpoints.checkpoints.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {weightData.weightCheckpoints.checkpoints.map((cp) => (
                            <span
                              key={cp.kg}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-metric text-xs font-medium ${
                                cp.reached
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                  : cp.isNext
                                    ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 text-[var(--text-muted)]"
                              }`}
                            >
                              {cp.reached ? "✓ " : ""}
                              {cp.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </Card>
                  )}

                  {weightData.stats.bmi?.limitationNote && (
                    <p className="text-xs text-[var(--text-muted)]">
                      {weightData.stats.bmi.limitationNote}
                    </p>
                  )}

                  {/* Weight chart */}
                  <Card>
                    <h2 className="mb-3 text-base font-semibold">Weight trend</h2>
                    {weightChartData.length === 0 ? (
                      <EmptyState
                        title="No weight readings yet"
                        description="Log your first weight above to see readings and weekly averages."
                      />
                    ) : (
                      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                        <LazyWeightTrendChart
                          data={weightChartData}
                          targetWeightKg={weightData.targetWeightKg}
                        />
                      </Suspense>
                    )}
                  </Card>

                  {/* Recent entries */}
                  {weightData.entries.length > 0 && (
                    <Card>
                      <h2 className="mb-2 text-base font-semibold">Recent readings</h2>
                      <ul className="divide-y divide-[var(--border-subtle)] text-sm">
                        {weightData.entries.slice(0, 10).map((e) => (
                          <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                            <div>
                              <span className="font-semibold">{e.weightKg} kg</span>
                              <span className="ml-2 text-xs text-[var(--text-secondary)]">{e.logDate}</span>
                              {e.notes && <p className="text-xs text-[var(--text-muted)]">{e.notes}</p>}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setPendingDelete({
                                  title: "Delete weight reading?",
                                  description: `Remove ${e.weightKg} kg logged on ${e.logDate}?`,
                                  action: async () => {
                                    await deleteWeight(e.id);
                                    await loadBody();
                                  },
                                });
                              }}
                              aria-label={`Delete weight entry ${e.weightKg} kg`}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}

                  {availableMeasurementMetrics.length > 0 && (
                    <Card className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold">Measurement trends</h2>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Neutral self-tracked tape readings over time.
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {availableMeasurementMetrics.map((m) => (
                            <Chip
                              key={m.key}
                              selected={activeMeasurementMetric === m.key}
                              onClick={() => setSelectedMetric(m.key)}
                              className="text-xs"
                            >
                              {m.label}
                            </Chip>
                          ))}
                        </div>
                      </div>

                      {activeMetricSummary && (
                        <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/60 p-2.5 text-xs">
                          <div>
                            <div className="text-[var(--text-muted)]">First ({activeMetricSummary.firstDate})</div>
                            <div className="font-metric font-semibold text-[var(--text-primary)]">
                              {activeMetricSummary.firstVal} cm
                            </div>
                          </div>
                          <div>
                            <div className="text-[var(--text-muted)]">Latest ({activeMetricSummary.latestDate})</div>
                            <div className="font-metric font-semibold text-[var(--text-primary)]">
                              {activeMetricSummary.latestVal} cm
                            </div>
                          </div>
                          <div>
                            <div className="text-[var(--text-muted)]">Change</div>
                            <div className="font-metric font-semibold text-[var(--text-primary)]">
                              {activeMetricSummary.diff > 0 ? "+" : ""}
                              {activeMetricSummary.diff} cm
                            </div>
                          </div>
                        </div>
                      )}

                      <Suspense fallback={<Skeleton className="h-52 w-full" />}>
                        <LazyMeasurementTrendChart
                          data={measurementChartData}
                          metric={activeMeasurementMetric}
                        />
                      </Suspense>
                    </Card>
                  )}

                  {measurements.length > 0 && (
                    <Card>
                      <h2 className="mb-2 text-base font-semibold">Recent measurements</h2>
                      <ul className="divide-y divide-[var(--border-subtle)] text-xs">
                        {measurements.slice(0, 5).map((m) => (
                          <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                            <div>
                              <span className="font-medium text-[var(--text-primary)]">{m.logDate}: </span>
                              {[
                                m.waistCm != null ? `Waist ${m.waistCm} cm` : null,
                                m.chestCm != null ? `Chest ${m.chestCm} cm` : null,
                                m.armCm != null ? `Arm ${m.armCm} cm` : null,
                                m.thighCm != null ? `Thigh ${m.thighCm} cm` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setPendingDelete({
                                  title: "Delete body measurement?",
                                  description: `Remove measurements logged on ${m.logDate}?`,
                                  action: async () => {
                                    await deleteMeasurement(m.id);
                                    await loadBody();
                                  },
                                });
                              }}
                              aria-label="Delete measurement"
                              className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ── SLEEP TAB ── */}
      {tab === "sleep" && (
        <div className="space-y-5">
          {sleepLoading && !sleepData ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <>
              <Card>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Log sleep</h2>
                  {calculatedSleepMinutes !== null && (
                    <Badge tone="accent">{formatDurationMinutes(calculatedSleepMinutes)}</Badge>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sleep-start" className="block text-sm font-medium">
                      Bedtime
                    </label>
                    <input
                      id="sleep-start"
                      type="datetime-local"
                      value={sleepStartInput}
                      onChange={(e) => setSleepStartInput(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="sleep-wake" className="block text-sm font-medium">
                      Wake time
                    </label>
                    <input
                      id="sleep-wake"
                      type="datetime-local"
                      value={wakeAtInput}
                      onChange={(e) => setWakeAtInput(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium">Self-rated sleep quality (optional)</span>
                    {sleepQuality !== null && (
                      <span className="text-xs text-[var(--accent-ink)]">
                        {sleepQuality}/5 · {SLEEP_QUALITY_LABELS[sleepQuality]}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={sleepQuality === n}
                        onClick={() => setSleepQuality(sleepQuality === n ? null : n)}
                        className={`min-h-[44px] rounded-[var(--radius-control)] border text-sm font-semibold transition ${
                          sleepQuality === n
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <NumberField
                    id="sleep-device-score"
                    label="Device wellness score (0–100)"
                    optional
                    integerOnly
                    hint="Optional wearable wellness score — not a medical measurement."
                    value={deviceScoreInput}
                    onValueChange={setDeviceScoreInput}
                    placeholder="e.g. 78"
                  />
                  <TextField
                    id="sleep-notes"
                    label="Notes"
                    optional
                    value={sleepNotes}
                    onChange={(e) => setSleepNotes(e.target.value)}
                    placeholder="Woke up once, felt rested..."
                  />
                </div>

                {sleepError && (
                  <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
                    {sleepError}
                  </p>
                )}

                <div className="mt-4 flex justify-end">
                  <Button onClick={() => void handleAddSleep()} disabled={savingSleep}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {savingSleep ? "Saving..." : "Log sleep"}
                  </Button>
                </div>
              </Card>

              {/* Optional sleep duration goal */}
              <Card padding="sm">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[160px] flex-1">
                    <NumberField
                      id="sleep-goal-hours"
                      label="Sleep duration goal (hours)"
                      optional
                      hint="General adult reference is 7–9 hours; set your own personal goal (not medical advice)."
                      value={sleepGoalHoursInput}
                      onValueChange={setSleepGoalHoursInput}
                      placeholder="e.g. 7.5"
                    />
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => void handleSaveSleepGoal()} disabled={savingSleepGoal}>
                    {savingSleepGoal ? "Saving..." : "Save goal"}
                  </Button>
                </div>
              </Card>

              {sleepData && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">Avg duration</div>
                      <div className="mt-1 text-lg font-semibold">
                        {sleepData.stats.avgDurationMinutes !== null
                          ? formatDurationMinutes(sleepData.stats.avgDurationMinutes)
                          : "—"}
                      </div>
                    </Card>
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">Avg bedtime</div>
                      <div className="mt-1 text-lg font-semibold">
                        {sleepData.stats.avgBedtime ?? "—"}
                      </div>
                    </Card>
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">Avg wake</div>
                      <div className="mt-1 text-lg font-semibold">
                        {sleepData.stats.avgWakeTime ?? "—"}
                      </div>
                    </Card>
                  </div>

                  <Card>
                    <h2 className="mb-3 text-base font-semibold">Last 14 days</h2>
                    {sleepChartData.length === 0 ? (
                      <EmptyState
                        title="No sleep entries yet"
                        description="Log your sleep above to see duration trends."
                      />
                    ) : (
                      <Suspense fallback={<Skeleton className="h-56 w-full" />}>
                        <LazySleepDurationChart
                          data={sleepChartData}
                          sleepTargetMinutes={sleepData.sleepTargetMinutes}
                        />
                      </Suspense>
                    )}
                  </Card>

                  {sleepData.entries.length > 0 && (
                    <Card>
                      <h2 className="mb-2 text-base font-semibold">Recent sleep</h2>
                      <ul className="divide-y divide-[var(--border-subtle)] text-sm">
                        {sleepData.entries.slice(0, 7).map((e) => (
                          <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                            <div>
                              <span className="font-semibold">{formatDurationMinutes(e.durationMinutes)}</span>
                              <span className="ml-2 text-xs text-[var(--text-secondary)]">Woke {e.logDate}</span>
                              {e.selfQuality !== null && (
                                <span className="ml-2 text-xs text-[var(--text-muted)]">
                                  · {SLEEP_QUALITY_LABELS[e.selfQuality]}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setPendingDelete({
                                  title: "Delete sleep entry?",
                                  description: `Remove ${formatDurationMinutes(e.durationMinutes)} logged on ${e.logDate}?`,
                                  action: async () => {
                                    await deleteSleep(e.id);
                                    await loadSleep();
                                  },
                                });
                              }}
                              aria-label={`Delete sleep entry on ${e.logDate}`}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ── OUTDOOR TAB ── */}
      {tab === "outdoor" && (
        <div className="space-y-5">
          {outdoorLoading && !outdoorData ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <>
              <Card>
                <h2 className="text-base font-semibold">Outdoor time</h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Track time spent outside in daylight.
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Time of day">
                  {(Object.keys(TIME_OF_DAY_LABELS) as TimeOfDay[]).map((tod) => (
                    <Chip
                      key={tod}
                      selected={outdoorTimeOfDay === tod}
                      onClick={() => setOutdoorTimeOfDay(tod)}
                    >
                      {TIME_OF_DAY_LABELS[tod]}
                    </Chip>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[10, 15, 30].map((m) => (
                    <Button
                      key={m}
                      variant="secondary"
                      disabled={savingOutdoor}
                      onClick={() => void handleQuickOutdoor(m)}
                    >
                      +{m} min
                    </Button>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-3">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">Outdoor timer</div>
                    <div className="text-lg font-semibold tabular-nums">
                      {timerStartMs
                        ? `${Math.floor(timerElapsedSec / 60)}m ${String(timerElapsedSec % 60).padStart(2, "0")}s`
                        : "Ready"}
                    </div>
                  </div>
                  {timerStartMs ? (
                    <Button size="sm" onClick={() => void handleStopOutdoorTimer()} disabled={savingOutdoor}>
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop &amp; save
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={handleStartOutdoorTimer}>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Start timer
                    </Button>
                  )}
                </div>

                {outdoorError && (
                  <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
                    {outdoorError}
                  </p>
                )}
              </Card>

              {outdoorData && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">Today</div>
                      <div className="mt-1 text-lg font-semibold">{outdoorData.todayTotalMinutes} min</div>
                    </Card>
                    <Card padding="sm">
                      <div className="text-xs text-[var(--text-secondary)]">This week</div>
                      <div className="mt-1 text-lg font-semibold">{outdoorData.weeklyTotalMinutes} min</div>
                    </Card>
                  </div>

                  {outdoorData.entries.length > 0 && (
                    <Card>
                      <h2 className="mb-2 text-base font-semibold">Recent outdoor sessions</h2>
                      <ul className="divide-y divide-[var(--border-subtle)] text-sm">
                        {outdoorData.entries.slice(0, 10).map((e) => (
                          <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                            <div>
                              <span className="font-semibold">{e.minutes} min</span>
                              <span className="ml-2 text-xs text-[var(--text-secondary)]">
                                {e.logDate} · {TIME_OF_DAY_LABELS[e.timeOfDay]}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setPendingDelete({
                                  title: "Delete outdoor session?",
                                  description: `Remove ${e.minutes} min logged on ${e.logDate}?`,
                                  action: async () => {
                                    await deleteOutdoor(e.id);
                                    await loadOutdoor();
                                  },
                                });
                              }}
                              aria-label={`Delete ${e.minutes} min outdoor entry`}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ── CHECK-IN TAB ── */}
      {tab === "checkin" && (
        <div className="space-y-5">
          {checkinLoading && !checkinData ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Card>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Today&apos;s check-in</h2>
                {checkinData?.checkin && <Badge tone="accent">Logged today</Badge>}
              </div>

              <div className="mt-4 space-y-5">
                <ScaleSelector
                  label="Energy"
                  labels={CHECKIN_ENERGY_LABELS}
                  value={energy}
                  onChange={setEnergy}
                />
                <ScaleSelector
                  label="Appetite"
                  labels={CHECKIN_APPETITE_LABELS}
                  value={appetite}
                  onChange={setAppetite}
                />
                <ScaleSelector
                  label="General wellness"
                  labels={CHECKIN_WELLNESS_LABELS}
                  value={wellness}
                  onChange={setWellness}
                />

                <TextField
                  id="checkin-notes"
                  label="Notes"
                  optional
                  value={checkinNotes}
                  onChange={(e) => setCheckinNotes(e.target.value)}
                  placeholder="Anything notable today?"
                />
              </div>

              {checkinError && (
                <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
                  {checkinError}
                </p>
              )}
              {checkinSavedMsg && (
                <p role="status" className="mt-3 text-sm text-[var(--accent-ink)]">
                  {checkinSavedMsg}
                </p>
              )}

              <div className="mt-4 flex justify-end">
                <Button onClick={() => void handleSaveCheckin()} disabled={savingCheckin}>
                  {savingCheckin ? "Saving..." : checkinData?.checkin ? "Update check-in" : "Save check-in"}
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "activity" && <ActivityTabPanel />}

      <ConfirmSheet
        open={Boolean(pendingDelete)}
        onClose={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={pendingDelete?.title ?? "Delete entry?"}
        description={pendingDelete?.description ?? ""}
        busy={deletingItem}
        error={deleteError}
      />
    </div>
  );
}

export default HealthPage;
