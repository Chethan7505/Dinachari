import {
  Activity,
  Calculator,
  CalendarClock,
  Droplets,
  Dumbbell,
  HeartPulse,
  Lock,
  Package,
  Pill,
  Plus,
  Sparkles,
  TrendingUp,
  Utensils,
  UtensilsCrossed,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../lib/i18n";
import { GuidedWorkoutsSection } from "./GuidedWorkoutsSection";
import { Badge, Button, Card, HelpGuideButton, Sheet } from "./ui";

function GoogleGlyph() {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-white">
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.91 6.72-4.91Z"
        />
      </svg>
    </span>
  );
}

export function GuestModeBanner({ onExit }: { onExit: () => void }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--accent)]/35 bg-[var(--accent-soft)]/70 px-4 py-2.5 text-xs"
    >
      <div className="flex items-center gap-2 text-[var(--text-primary)]">
        <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
        <span>{t("auth.guestBanner")}</span>
      </div>
      <div className="flex items-center gap-2">
        <a
          href="/api/auth/google"
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white transition hover:bg-[var(--accent-hover)]"
        >
          <GoogleGlyph />
          {t("auth.signInGoogle")}
        </a>
        <button
          type="button"
          onClick={onExit}
          className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          {t("auth.backToPreview")}
        </button>
      </div>
    </div>
  );
}

export function GuestSignInSheet({
  open,
  onClose,
  actionLabel,
}: {
  open: boolean;
  onClose: () => void;
  actionLabel: string;
}) {
  const { t } = useI18n();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("auth.guestModalTitle")}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("auth.continueGuest")}
          </Button>
          <a
            href="/api/auth/google"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)]"
          >
            <GoogleGlyph />
            {t("auth.signInGoogle")}
          </a>
        </div>
      }
    >
      <div className="space-y-3 text-sm text-[var(--text-secondary)]">
        <p>
          To <strong className="text-[var(--text-primary)]">{actionLabel}</strong>,{" "}
          {t("auth.guestModalDesc")}
        </p>
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3 text-xs leading-relaxed">
          <p className="font-medium text-[var(--text-primary)]">What you can try as a guest:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>Browse the full Indian &amp; PG food library (including Kannada &amp; Hindi search)</li>
            <li>Calculate your BMI, BMR, TDEE, and activity-adjusted protein targets</li>
            <li>Preview personalized home/gym workout plans, animations &amp; live audio coaching</li>
          </ul>
        </div>
      </div>
    </Sheet>
  );
}

export function GuestHomeView() {
  const [gateAction, setGateAction] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent-ink)]">
            Interactive Preview
          </p>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Explore Dinachari
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Try the nutrition calculator and food library right away. Sign in with Google when you
            are ready to log meals and save your daily routine.
          </p>
        </div>

        <HelpGuideButton
          ariaLabel="How to get started with Dinachari"
          label="How it works"
          title="Getting started with Dinachari"
          intro="Dinachari keeps meals, hydration, habits, workouts, and watch data in one calm workspace."
          sections={[
            {
              heading: "1. Explore as Guest (no account needed)",
              steps: [
                "Open the Nutrition Target Calculator to compute your BMI, BMR, TDEE, and activity-adjusted protein target.",
                "Browse the Indian & PG Food Library (supports English, Kannada, and Hindi names).",
                "Tap any '?' icon across the app to view step-by-step watch sync and logging guides.",
              ],
            },
            {
              heading: "2. Sign in with Google to log & save",
              steps: [
                "Tap 'Sign in with Google' with your Gmail account.",
                "Complete the 2-minute profile setup so your protein, energy, and meal suggestions match your activity and diet.",
                "Log meals in one tap from your PG mess menu, track water, habits, workouts, and connect your smartwatch.",
              ],
            },
          ]}
        />
      </div>

      {/* Interactive Try-Right-Now cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card padding="md" className="flex flex-col justify-between gap-4 border-[var(--accent)]/35">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--accent-ink)]">
              <Calculator className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">Try right now</span>
            </div>
            <h2 className="font-display text-lg font-semibold">
              Calculate your protein &amp; calorie targets
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Activity- and goal-aware estimates (0.83–1.8 g/kg protein, Mifflin-St Jeor energy,
              and hydration) — works statelessly without signing in.
            </p>
          </div>
          <div>
            <Link
              to="/onboarding"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)]"
            >
              Open target calculator
            </Link>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--accent-ink)]">
              <Dumbbell className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">Guided coach</span>
            </div>
            <h2 className="font-display text-lg font-semibold">
              Personalized Workouts &amp; Audio Coach
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Home (no equipment or dumbbells) or full gym splits, Trainer Library across Strength,
              HIIT, Yoga &amp; Mobility, animations, timers, and EN/KN/HI voice cues.
            </p>
          </div>
          <div>
            <Link
              to="/workouts"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
            >
              Preview workouts
            </Link>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--secondary-ink)]">
              <Utensils className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">Open access</span>
            </div>
            <h2 className="font-display text-lg font-semibold">
              Browse the Indian &amp; PG Food Library
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Search 70+ everyday Indian dishes, protein staples (whey, eggs, paneer, soya, curd,
              sattu), and filter by No-cook or Kettle prep.
            </p>
          </div>
          <div>
            <Link
              to="/foods"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
            >
              Explore foods
            </Link>
          </div>
        </Card>
      </div>

      {/* Interactive Home Preview (triggers Google Sign-in prompt on logging actions) */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-semibold">Daily Logging Workspace</h2>
              <Badge tone="neutral">Sign in to log</Badge>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Sample layout showing your quick actions. Tap any action to sign in with Google and
              start recording your own logs.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5 font-medium">
                <UtensilsCrossed className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                Meals &amp; Protein
              </span>
              <span className="font-metric">Demo</span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Log Indian dishes, PG mess menus, or AI photo estimates.
            </p>
            <Button
              size="sm"
              className="mt-3 w-full"
              onClick={() => setGateAction("log a meal")}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Log a meal
            </Button>
          </div>

          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5 font-medium">
                <Droplets className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                Hydration
              </span>
              <span className="font-metric">Demo</span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              One-tap water presets (+250 ml, +500 ml) with gentle daily targets.
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              onClick={() => setGateAction("log water intake")}
            >
              +250 ml water
            </Button>
          </div>

          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5 font-medium">
                <Dumbbell className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                Workouts &amp; Watch
              </span>
              <span className="font-metric">Demo</span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Track sets, PR hints, rest timer, and Health Connect / NoiseFit steps.
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              onClick={() => setGateAction("log a workout")}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Log workout
            </Button>
          </div>
        </div>
      </Card>

      <GuestSignInSheet
        open={Boolean(gateAction)}
        onClose={() => setGateAction(null)}
        actionLabel={gateAction ?? "save your logs"}
      />
    </div>
  );
}

type GatedViewKey =
  | "meals"
  | "health"
  | "workouts"
  | "supplements"
  | "pantry"
  | "insights"
  | "settings";

const GATED_VIEW_INFO: Record<
  GatedViewKey,
  {
    title: string;
    subtitle: string;
    actionLabel: string;
    icon: typeof UtensilsCrossed;
    highlights: string[];
    guideTitle: string;
    guideSections: Array<{ heading: string; steps: string[]; note?: string }>;
  }
> = {
  meals: {
    title: "Meals & PG Mess Menu",
    subtitle: "Sign in with Google to log your meals, track daily protein, and save your PG menu.",
    actionLabel: "log meals and track nutrition",
    icon: UtensilsCrossed,
    highlights: [
      "Log everyday Indian dishes with realistic serving sizes (katori, piece, scoop, bowl).",
      "Save your repeating PG / hostel weekly mess menu and log meals in one tap.",
      "See smart 'What to eat next' suggestions matched to your protein gap, diet, and pantry.",
    ],
    guideTitle: "How meal logging works",
    guideSections: [
      {
        heading: "Logging your daily meals",
        steps: [
          "Sign in with Google and open Meals → Tap 'Log a meal'.",
          "Search by English, Kannada, or Hindi food names, pick serving size, and save.",
          "Use 'PG Mess Menu' to save your weekly hostel menu once and tap 'I ate this' daily.",
          "Or tap 'AI Estimate' to describe or photograph a meal and confirm items before saving.",
        ],
      },
    ],
  },
  health: {
    title: "Health & Smartwatch Sync",
    subtitle:
      "Sign in with Google to log body weight, sleep, outdoor time, daily check-ins, and smartwatch data.",
    actionLabel: "save health logs or connect your smartwatch",
    icon: HeartPulse,
    highlights: [
      "Weekly-average weight trends, optional waist/chest/arm/thigh trends, and gentle stepping stones.",
      "Connect Android Health Connect, NoiseFit, or Google Fit via Live Auto-Sync or JSON/CSV import.",
      "Track sleep duration, outdoor daylight timer, and quick 1–5 daily energy check-ins.",
    ],
    guideTitle: "How to connect your smartwatch & download watch files",
    guideSections: [
      {
        heading: "Option 1: Live Auto-Sync (Android Health Connect / NoiseFit)",
        steps: [
          "In your NoiseFit (or watch) app, enable sync to Android Health Connect.",
          "Sign in to Dinachari, open Health → Activity → Live Auto-Sync, and generate your personal webhook key.",
          "Use a free Android automation app (Health Sync, MacroDroid, or Tasker) to POST daily steps, sleep, and heart rate automatically.",
        ],
      },
      {
        heading: "Option 2: Download JSON/CSV Export & Import",
        steps: [
          "Google Fit: Open takeout.google.com → select only 'Fit' → Export once → unzip and upload the Daily Activity Metrics CSV or JSON file.",
          "Health Connect: Open Android Settings → Health Connect → Manage data → Export data, then upload the JSON file in Dinachari.",
          "NoiseFit / Watch apps: Export your CSV/JSON summary from Profile → Settings → Export Data, then upload it inside Health → Activity → Import Watch File.",
        ],
      },
    ],
  },
  workouts: {
    title: "Workouts & Progression",
    subtitle: "Sign in with Google to log workouts, track PRs, and save reusable gym templates.",
    actionLabel: "log workouts and track exercise progress",
    icon: Dumbbell,
    highlights: [
      "Log quick sessions or full sets/reps/weights with last-session and PR hints inline.",
      "Built-in rest timer (60s / 90s / 120s) right inside the workout logger.",
      "Track exercise progression charts and weekly strength targets.",
    ],
    guideTitle: "How workout logging works",
    guideSections: [
      {
        heading: "Logging a workout",
        steps: [
          "Sign in with Google and go to Workouts → Tap 'Log workout'.",
          "Pick an activity category, add exercises with sets/reps/weight, and use the built-in rest timer.",
          "Tick 'Save as reusable workout template' to reuse your gym split next week.",
        ],
      },
    ],
  },
  supplements: {
    title: "Supplements & Refill Alerts",
    subtitle: "Sign in with Google to track daily supplements, schedules, and bottle refill counts.",
    actionLabel: "track supplements and schedules",
    icon: Pill,
    highlights: [
      "Track daily vitamins, whey, creatine, or minerals with scheduled reminders.",
      "Automatic servings-remaining countdown and one-tap add to your grocery list.",
    ],
    guideTitle: "How supplement tracking works",
    guideSections: [
      {
        heading: "Adding a supplement",
        steps: [
          "Sign in with Google and open Supplements → Tap 'Add supplement'.",
          "Enter name, serving size, optional schedule, and servings remaining for automatic refill alerts.",
        ],
      },
    ],
  },
  pantry: {
    title: "Pantry, Grocery & Food Budget",
    subtitle: "Sign in with Google to track room stock, expiry reminders, and monthly food spend.",
    actionLabel: "manage your pantry and food budget",
    icon: Package,
    highlights: [
      "Track PG/hostel pantry stock with low-stock and expiry alerts.",
      "Log food expenses against your optional monthly ₹ budget.",
      "Expiring pantry items automatically boost matching ideas in 'What to eat next'.",
    ],
    guideTitle: "How pantry & budget tracking works",
    guideSections: [
      {
        heading: "Managing your pantry",
        steps: [
          "Sign in with Google and open Pantry & Budget.",
          "Add items you keep in your room (eggs, curd, peanuts, whey, oats) with optional expiry dates.",
          "Track grocery expenses in INR and check off your shopping list.",
        ],
      },
    ],
  },
  insights: {
    title: "Weekly & Monthly Insights",
    subtitle: "Sign in with Google to unlock trend charts, reflections, CSV/JSON export, and printable reports.",
    actionLabel: "view personal insights and reports",
    icon: TrendingUp,
    highlights: [
      "Modular weekly and monthly summaries across habits, protein, hydration, sleep, and spend.",
      "Gentle weekly reflection journal with zero streak guilt.",
      "Export JSON, CSV, or print / save a clean PDF summary anytime.",
    ],
    guideTitle: "About Insights & Reports",
    guideSections: [
      {
        heading: "Using reports",
        steps: [
          "Sign in with Google and log a few days of meals, water, or sleep.",
          "Switch between Weekly and Monthly views to spot gentle patterns.",
          "Export your records as JSON, CSV, or tap Print / PDF for a clean summary.",
        ],
      },
    ],
  },
  settings: {
    title: "Profile, Targets & Privacy",
    subtitle: "Sign in with Google to save your profile, customize nutrition targets, and manage reminders.",
    actionLabel: "save profile and nutrition target settings",
    icon: Activity,
    highlights: [
      "Adjust height, activity level, diet type, allergies, and living setup anytime.",
      "Customize daily protein (with quick g/kg presets), calories, fibre, and water targets.",
      "Export all your data as JSON or permanently delete your account anytime.",
    ],
    guideTitle: "How targets & privacy work",
    guideSections: [
      {
        heading: "Privacy & account ownership",
        steps: [
          "Every user's data is isolated with PostgreSQL Row-Level Security tied to their Google account.",
          "You can export all your data or delete your account permanently from Settings at any time.",
        ],
      },
    ],
  },
};

export function GuestPreviewSection({ view }: { view: GatedViewKey }) {
  const info = GATED_VIEW_INFO[view];
  const Icon = info.icon;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">{info.title}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{info.subtitle}</p>
        </div>
        <HelpGuideButton
          ariaLabel={`Guide for ${info.title}`}
          label="How it works"
          title={info.guideTitle}
          sections={info.guideSections}
        />
      </div>

      <Card padding="lg" className="space-y-5">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Google sign-in required to {info.actionLabel}
              </h2>
              <Badge tone="neutral">Private to your account</Badge>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Personal meal logs, body metrics, and watch sync data are stored privately under your
              Gmail account so they never mix with anyone else&apos;s data.
            </p>
          </div>
        </div>

        <ul className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 p-4 text-sm text-[var(--text-secondary)]">
          {info.highlights.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/api/auth/google"
            className="inline-flex min-h-[46px] items-center gap-2.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-5 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
          >
            <GoogleGlyph />
            Sign in with Google
          </a>
          <Link
            to="/onboarding"
            className="inline-flex min-h-[46px] items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
          >
            <CalendarClock className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
            Try target calculator
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function GuestWorkoutsView() {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<"plan" | "library">("plan");
  const [gateAction, setGateAction] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {t("workouts.title")}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            {t("workouts.subtitle")}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setGateAction("log a finished workout")}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("workouts.logManualBtn")}
        </Button>
      </div>

      <div role="tablist" aria-label="Guest workout sections" className="flex flex-wrap gap-2">
        {(
          [
            { id: "plan", label: t("workouts.tabPlan") },
            { id: "library", label: t("workouts.tabLibrary") },
          ] as const
        ).map((tabItem) => {
          const active = subTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tabItem.id)}
              className={`min-h-[42px] rounded-xl border px-4 text-sm font-medium transition-colors ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              }`}
            >
              {tabItem.label}
            </button>
          );
        })}
      </div>

      <GuidedWorkoutsSection
        activeSubTab={subTab}
        guestMode
        onRequireAuth={(action) => setGateAction(action)}
        onManualLogClick={() => setGateAction("log a finished workout")}
      />

      <GuestSignInSheet
        open={Boolean(gateAction)}
        onClose={() => setGateAction(null)}
        actionLabel={gateAction ?? "save your workout plan and logs"}
      />
    </div>
  );
}

