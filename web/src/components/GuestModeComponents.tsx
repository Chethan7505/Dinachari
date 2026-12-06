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
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../lib/i18n";
import { Badge, Button, Card, HelpGuideButton, Sheet, Skeleton } from "./ui";

const LazyGuidedWorkoutsSection = lazy(() =>
  import("./GuidedWorkoutsSection").then((m) => ({ default: m.GuidedWorkoutsSection }))
);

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
  const { t, tr } = useI18n();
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
          {tr("To ", "", "")}
          <strong className="text-[var(--text-primary)]">{actionLabel}</strong>
          {tr(", ", " — ", " — ")}
          {t("auth.guestModalDesc")}
        </p>
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3 text-xs leading-relaxed">
          <p className="font-medium text-[var(--text-primary)]">
            {tr(
              "What you can try as a guest:",
              "ಅತಿಥಿಯಾಗಿ ನೀವು ಏನೆಲ್ಲಾ ಪ್ರಯತ್ನಿಸಬಹುದು:",
              "अतिथि के रूप में आप क्या आज़मा सकते हैं:"
            )}
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>
              {tr(
                "Browse the full Indian & PG food library (including Kannada & Hindi search)",
                "ಸಂಪೂರ್ಣ ಭಾರತೀಯ ಮತ್ತು ಪಿಜಿ ಆಹಾರ ಕೋಶವನ್ನು ಹುಡುಕಿ (ಕನ್ನಡ ಮತ್ತು ಹಿಂದಿ ಹುಡುಕಾಟ ಸಹಿತ)",
                "पूरी भारतीय और पीजी फूड लाइब्रेरी देखें (कन्नड़ और हिंदी खोज सहित)"
              )}
            </li>
            <li>
              {tr(
                "Calculate your BMI, BMR, TDEE, and activity-adjusted protein targets",
                "ನಿಮ್ಮ BMI, BMR, TDEE ಮತ್ತು ಚಟುವಟಿಕೆಗೆ ತಕ್ಕ ಪ್ರೋಟೀನ್ ಗುರಿಗಳನ್ನು ಲೆಕ್ಕಾಚಾರ ಮಾಡಿ",
                "अपना BMI, BMR, TDEE और गतिविधि-आधारित प्रोटीन लक्ष्य निकालें"
              )}
            </li>
            <li>
              {tr(
                "Preview personalized home/gym workout plans, animations & live audio coaching",
                "ಮನೆ/ಜಿಮ್ ವ್ಯಾಯಾಮ ಯೋಜನೆಗಳು, ಅನಿಮೇಷನ್ ಮತ್ತು ಲೈವ್ ಆಡಿಯೋ ಮಾರ್ಗದರ್ಶನವನ್ನು ಪ್ರಯತ್ನಿಸಿ",
                "होम/जिम वर्कआउट प्लान, एनीमेशन और लाइव ऑडियो कोचिंग का अनुभव करें"
              )}
            </li>
          </ul>
        </div>
      </div>
    </Sheet>
  );
}

export function GuestHomeView() {
  const { tr } = useI18n();
  const [gateAction, setGateAction] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent-ink)]">
            {tr("Interactive Preview", "ಸಂವಾದಾತ್ಮಕ ಪೂರ್ವವೀಕ್ಷಣೆ", "इंटरैक्टिव पूर्वावलोकन")}
          </p>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {tr("Explore Dinachari", "ದಿನಚರಿಯನ್ನು ಅನ್ವೇಷಿಸಿ", "दिनचर्या एक्सप्लोर करें")}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            {tr(
              "Try the nutrition calculator and food library right away. Sign in with Google when you are ready to log meals and save your daily routine.",
              "ಪೌಷ್ಟಿಕಾಂಶ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ಮತ್ತು ಆಹಾರ ಕೋಶವನ್ನು ಈಗಲೇ ಪ್ರಯತ್ನಿಸಿ. ಊಟ ಮತ್ತು ದಿನಚರಿ ಉಳಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
              "पोषण कैलकुलेटर और फूड लाइब्रेरी अभी आज़माएँ। भोजन और दिनचर्या सहेजने के लिए Google से साइन इन करें।"
            )}
          </p>
        </div>

        <HelpGuideButton
          ariaLabel={tr(
            "How to get started with Dinachari",
            "ದಿನಚರಿ ಪ್ರಾರಂಭಿಸುವುದು ಹೇಗೆ",
            "दिनचर्या शुरू कैसे करें"
          )}
          label={tr("How it works", "ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ", "यह कैसे काम करता है")}
          title={tr(
            "Getting started with Dinachari",
            "ದಿನಚರಿ ಪ್ರಾರಂಭಿಸುವ ಮಾರ್ಗದರ್ಶಿ",
            "दिनचर्या शुरुआत गाइड"
          )}
          intro={tr(
            "Dinachari keeps meals, hydration, habits, workouts, and watch data in one calm workspace.",
            "ದಿನಚರಿ ನಿಮ್ಮ ಊಟ, ನೀರು, ಅಭ್ಯಾಸಗಳು, ವ್ಯಾಯಾಮ ಮತ್ತು ವಾಚ್ ಡೇಟಾವನ್ನು ಒಂದೇ ಶಾಂತ ಜಾಗದಲ್ಲಿ ಇರಿಸುತ್ತದೆ.",
            "दिनचर्या आपके भोजन, पानी, आदतों, वर्कआउट और वॉच डेटा को एक शांत जगह पर रखता है।"
          )}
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
              <span className="text-xs font-semibold uppercase tracking-wide">
                {tr("Try right now", "ಈಗಲೇ ಪ್ರಯತ್ನಿಸಿ", "अभी आज़माएँ")}
              </span>
            </div>
            <h2 className="font-display text-lg font-semibold">
              {tr(
                "Calculate your protein & calorie targets",
                "ನಿಮ್ಮ ಪ್ರೋಟೀನ್ ಮತ್ತು ಕ್ಯಾಲೋರಿ ಗುರಿಗಳನ್ನು ಲೆಕ್ಕಾಚಾರ ಮಾಡಿ",
                "अपने प्रोटीन और कैलोरी लक्ष्य निकालें"
              )}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {tr(
                "Activity- and goal-aware estimates (0.83–1.8 g/kg protein, Mifflin-St Jeor energy, and hydration) — works statelessly without signing in.",
                "ಚಟುವಟಿಕೆ ಮತ್ತು ಗುರಿಗೆ ಅನುಗುಣವಾದ ಅಂದಾಜುಗಳು (0.83–1.8 g/kg ಪ್ರೋಟೀನ್, ಶಕ್ತಿ ಮತ್ತು ನೀರು) — ಸೈನ್ ಇನ್ ಇಲ್ಲದೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ.",
                "गतिविधि और लक्ष्य के अनुसार अनुमान (0.83–1.8 g/kg प्रोटीन, ऊर्जा और पानी) — बिना साइन इन के काम करता है।"
              )}
            </p>
          </div>
          <div>
            <Link
              to="/onboarding"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)]"
            >
              {tr("Open target calculator", "ಗುರಿ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ತೆರೆಯಿರಿ", "लक्ष्य कैलकुलेटर खोलें")}
            </Link>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--accent-ink)]">
              <Dumbbell className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                {tr("Guided coach", "ಮಾರ್ಗದರ್ಶಿ ಕೋಚ್", "गाइडेड कोच")}
              </span>
            </div>
            <h2 className="font-display text-lg font-semibold">
              {tr(
                "Personalized Workouts & Audio Coach",
                "ವೈಯಕ್ತಿಕ ವ್ಯಾಯಾಮ ಮತ್ತು ಆಡಿಯೋ ಕೋಚ್",
                "व्यक्तिगत वर्कआउट और ऑडियो कोच"
              )}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {tr(
                "Home (no equipment or dumbbells) or full gym splits, Trainer Library across Strength, HIIT, Yoga & Mobility, animations, timers, and EN/KN/HI voice cues.",
                "ಮನೆ ಅಥವಾ ಜಿಮ್ ಯೋಜನೆಗಳು, ಸ್ಟ್ರೆಂತ್, HIIT, ಯೋಗ ಮತ್ತು ಮೊಬಿಲಿಟಿ, ಅನಿಮೇಷನ್, ಟೈಮರ್ ಮತ್ತು ಕನ್ನಡ/ಹಿಂದಿ/ಇಂಗ್ಲಿಷ್ ಧ್ವನಿ ಮಾರ್ಗದರ್ಶನ.",
                "होम या जिम प्लान, स्ट्रेंथ, HIIT, योग और मोबिलिटी, एनीमेशन, टाइमर और हिंदी/कन्नड़/अंग्रेज़ी वॉइस गाइड।"
              )}
            </p>
          </div>
          <div>
            <Link
              to="/workouts"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
            >
              {tr("Preview workouts", "ವ್ಯಾಯಾಮ ಪೂರ್ವವೀಕ್ಷಣೆ", "वर्कआउट देखें")}
            </Link>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--secondary-ink)]">
              <Utensils className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                {tr("Open access", "ಮುಕ್ತ ಪ್ರವೇಶ", "ओपन एक्सेस")}
              </span>
            </div>
            <h2 className="font-display text-lg font-semibold">
              {tr(
                "Browse the Indian & PG Food Library",
                "ಭಾರತೀಯ ಮತ್ತು ಪಿಜಿ ಆಹಾರ ಕೋಶ ನೋಡಿ",
                "भारतीय और पीजी फूड लाइब्रेरी देखें"
              )}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {tr(
                "Search 70+ everyday Indian dishes, protein staples (whey, eggs, paneer, soya, curd, sattu), and filter by No-cook or Kettle prep.",
                "70+ ದೈನಂದಿನ ಭಾರತೀಯ ಆಹಾರಗಳು, ಪ್ರೋಟೀನ್ ಮೂಲಗಳು (ಮೊಟ್ಟೆ, ಪನೀರ್, ಸೋಯಾ, ಮೊಸರು, ಸತ್ತು) ಮತ್ತು ಅಡುಗೆ ವಿಧಾನದ ಫಿಲ್ಟರ್.",
                "70+ रोज़मर्रा के भारतीय व्यंजन, प्रोटीन स्रोत (अंडे, पनीर, सोया, दही, सत्तू) खोजें और बिना पकाए या केटल से फ़िल्टर करें।"
              )}
            </p>
          </div>
          <div>
            <Link
              to="/foods"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
            >
              {tr("Explore foods", "ಆಹಾರಗಳನ್ನು ಅನ್ವೇಷಿಸಿ", "भोजन एक्सप्लोर करें")}
            </Link>
          </div>
        </Card>
      </div>

      {/* Interactive Home Preview (triggers Google Sign-in prompt on logging actions) */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-semibold">
                {tr("Daily Logging Workspace", "ದೈನಂದಿನ ಲಾಗಿಂಗ್ ಕಾರ್ಯಕ್ಷೇತ್ರ", "दैनिक लॉगिंग कार्यक्षेत्र")}
              </h2>
              <Badge tone="neutral">
                {tr("Sign in to log", "ದಾಖಲಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ", "लॉग करने के लिए साइन इन करें")}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {tr(
                "Sample layout showing your quick actions. Tap any action to sign in with Google and start recording your own logs.",
                "ನಿಮ್ಮ ತ್ವರಿತ ಕ್ರಿಯೆಗಳ ಮಾದರಿ. ನಿಮ್ಮ ಸ್ವಂತ ದಾಖಲೆಗಳನ್ನು ಉಳಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
                "आपके त्वरित कार्यों का नमूना। अपने लॉग रिकॉर्ड करने के लिए किसी भी बटन पर टैप कर Google से साइन इन करें।"
              )}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5 font-medium">
                <UtensilsCrossed className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                {tr("Meals & Protein", "ಊಟ ಮತ್ತು ಪ್ರೋಟೀನ್", "भोजन और प्रोटीन")}
              </span>
              <span className="font-metric">{tr("Demo", "ಡೆಮೊ", "डेमो")}</span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              {tr(
                "Log Indian dishes, PG mess menus, or AI photo estimates.",
                "ಭಾರತೀಯ ಆಹಾರಗಳು, ಪಿಜಿ ಮೆಸ್ ಮೆನು ಅಥವಾ ಫೋಟೋ ಅಂದಾಜುಗಳನ್ನು ದಾಖಲಿಸಿ.",
                "भारतीय व्यंजन, पीजी मेस मेनू या फोटो अनुमान लॉग करें।"
              )}
            </p>
            <Button
              size="sm"
              className="mt-3 w-full"
              onClick={() => setGateAction(tr("log a meal", "ಊಟ ದಾಖಲಿಸಲು", "भोजन लॉग करने के लिए"))}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {tr("Log a meal", "ಊಟ ದಾಖಲಿಸಿ", "भोजन लॉग करें")}
            </Button>
          </div>

          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5 font-medium">
                <Droplets className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                {tr("Hydration", "ನೀರಿನ ಸೇವನೆ", "हाइड्रेशन")}
              </span>
              <span className="font-metric">{tr("Demo", "ಡೆಮೊ", "डेमो")}</span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              {tr(
                "One-tap water presets (+250 ml, +500 ml) with gentle daily targets.",
                "ಒಂದೇ ಟ್ಯಾಪ್ ನೀರಿನ ಬಟನ್‌ಗಳು (+250 ml, +500 ml) ಮತ್ತು ದೈನಂದಿನ ಗುರಿ.",
                "एक-टैप पानी प्रीसेट (+250 ml, +500 ml) और दैनिक लक्ष्य।"
              )}
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              onClick={() => setGateAction(tr("log water intake", "ನೀರು ದಾಖಲಿಸಲು", "पानी लॉग करने के लिए"))}
            >
              {tr("+250 ml water", "+250 ml ನೀರು", "+250 ml पानी")}
            </Button>
          </div>

          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5 font-medium">
                <Dumbbell className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                {tr("Workouts & Watch", "ವ್ಯಾಯಾಮ ಮತ್ತು ವಾಚ್", "वर्कआउट और स्मार्टवॉच")}
              </span>
              <span className="font-metric">{tr("Demo", "ಡೆಮೊ", "डेमो")}</span>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              {tr(
                "Track sets, PR hints, rest timer, and Health Connect / NoiseFit steps.",
                "ಸೆಟ್‌ಗಳು, PR, ವಿಶ್ರಾಂತಿ ಟೈಮರ್ ಮತ್ತು Health Connect / NoiseFit ಹೆಜ್ಜೆಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
                "सेट्स, पीआर, रेस्ट टाइमर और Health Connect / NoiseFit कदम ट्रैक करें।"
              )}
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              onClick={() => setGateAction(tr("log a workout", "ವ್ಯಾಯಾಮ ದಾಖಲಿಸಲು", "वर्कआउट लॉग करने के लिए"))}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {tr("Log workout", "ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ", "वर्कआउट लॉग करें")}
            </Button>
          </div>
        </div>
      </Card>

      <GuestSignInSheet
        open={Boolean(gateAction)}
        onClose={() => setGateAction(null)}
        actionLabel={gateAction ?? tr("save your logs", "ದಾಖಲೆಗಳನ್ನು ಉಳಿಸಲು", "अपने लॉग सहेजने के लिए")}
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
  const { t, tr } = useI18n();
  const info = GATED_VIEW_INFO[view];
  const Icon = info.icon;

  const localizedViewCopy: Record<
    GatedViewKey,
    { title: string; subtitle: string; cardHeading: string; highlights: string[] }
  > = {
    meals: {
      title: tr("Meals & PG Mess Menu", "ಊಟ ಮತ್ತು ಪಿಜಿ ಮೆಸ್ ಮೆನು", "भोजन और पीजी मेस मेनू"),
      subtitle: tr(
        "Sign in with Google to log your meals, track daily protein, and save your PG menu.",
        "ನಿಮ್ಮ ಊಟವನ್ನು ದಾಖಲಿಸಲು, ದೈನಂದಿನ ಪ್ರೋಟೀನ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಮತ್ತು ಪಿಜಿ ಮೆನು ಉಳಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "अपना भोजन लॉग करने, दैनिक प्रोटीन ट्रैक करने और पीजी मेनू सहेजने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to log meals and track nutrition",
        "ಊಟ ದಾಖಲಿಸಲು ಮತ್ತು ಪೌಷ್ಟಿಕಾಂಶ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "भोजन लॉग करने और पोषण ट्रैक करने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Log everyday Indian dishes with realistic serving sizes (katori, piece, scoop, bowl).",
          "ನೈಜ ಪ್ರಮಾಣಗಳೊಂದಿಗೆ (ಕಟೋರಿ, ಪೀಸ್, ಸ್ಕೂಪ್, ಬೌಲ್) ದೈನಂದಿನ ಭಾರತೀಯ ಆಹಾರಗಳನ್ನು ದಾಖಲಿಸಿ.",
          "वास्तविक मात्रा (कटोरी, पीस, स्कूप, बाउल) के साथ रोज़मर्रा के भारतीय व्यंजन लॉग करें।"
        ),
        tr(
          "Save your repeating PG / hostel weekly mess menu and log meals in one tap.",
          "ನಿಮ್ಮ ವಾರದ ಪಿಜಿ / ಹಾಸ್ಟೆಲ್ ಮೆಸ್ ಮೆನುವನ್ನು ಉಳಿಸಿ ಮತ್ತು ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ದಾಖಲಿಸಿ.",
          "अपना साप्ताहिक पीजी / हॉस्टल मेस मेनू सहेजें और एक टैप में भोजन लॉग करें।"
        ),
        tr(
          "See smart 'What to eat next' suggestions matched to your protein gap, diet, and pantry.",
          "ನಿಮ್ಮ ಪ್ರೋಟೀನ್ ಅಂತರ, ಆಹಾರ ಪದ್ಧತಿ ಮತ್ತು ಪ್ಯಾಂಟ್ರಿಗೆ ತಕ್ಕ 'ಮುಂದೆ ಏನು ತಿನ್ನಬೇಕು' ಸಲಹೆಗಳನ್ನು ನೋಡಿ.",
          "अपने प्रोटीन अंतर, आहार और पैंट्री के अनुसार 'आगे क्या खाएँ' के स्मार्ट सुझाव देखें।"
        ),
      ],
    },
    health: {
      title: tr("Health & Smartwatch Sync", "ಆರೋಗ್ಯ ಮತ್ತು ಸ್ಮಾರ್ಟ್‌ವಾಚ್ ಸಿಂಕ್", "स्वास्थ्य और स्मार्टवॉच सिंक"),
      subtitle: tr(
        "Sign in with Google to log body weight, sleep, outdoor time, daily check-ins, and smartwatch data.",
        "ತೂಕ, ನಿದ್ರೆ, ಹೊರಾಂಗಣ ಸಮಯ, ದೈನಂದಿನ ಚೆಕ್-ಇನ್ ಮತ್ತು ಸ್ಮಾರ್ಟ್‌ವಾಚ್ ಡೇಟಾ ದಾಖಲಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "वज़न, नींद, बाहरी समय, दैनिक चेक-इन और स्मार्टवॉच डेटा लॉग करने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to save health logs or connect your smartwatch",
        "ಆರೋಗ್ಯ ದಾಖಲೆ ಉಳಿಸಲು ಅಥವಾ ಸ್ಮಾರ್ಟ್‌ವಾಚ್ ಸಂಪರ್ಕಿಸಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "स्वास्थ्य लॉग सहेजने या स्मार्टवॉच जोड़ने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Weekly-average weight trends, optional waist/chest/arm/thigh trends, and gentle stepping stones.",
          "ವಾರದ ಸರಾಸರಿ ತೂಕದ ಪ್ರವೃತ್ತಿಗಳು ಮತ್ತು ದೇಹದ ಅಳತೆಗಳ ದಾಖಲೆ.",
          "साप्ताहिक औसत वज़न ट्रेंड और शरीर के माप का रिकॉर्ड।"
        ),
        tr(
          "Connect Android Health Connect, NoiseFit, or Google Fit via Live Auto-Sync or JSON/CSV import.",
          "ಲೈವ್ ಆಟೋ-ಸಿಂಕ್ ಅಥವಾ JSON/CSV ಆಮದು ಮೂಲಕ Health Connect, NoiseFit ಅಥವಾ Google Fit ಸಂಪರ್ಕಿಸಿ.",
          "लाइव ऑटो-सिंक या JSON/CSV इम्पोर्ट से Health Connect, NoiseFit या Google Fit जोड़ें।"
        ),
        tr(
          "Track sleep duration, outdoor daylight timer, and quick 1–5 daily energy check-ins.",
          "ನಿದ್ರೆಯ ಅವಧಿ, ಹೊರಾಂಗಣ ಸೂರ್ಯನ ಬೆಳಕಿನ ಟೈಮರ್ ಮತ್ತು ದೈನಂದಿನ ಶಕ್ತಿ ಚೆಕ್-ಇನ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
          "नींद की अवधि, बाहरी धूप टाइमर और दैनिक ऊर्जा चेक-इन ट्रैक करें।"
        ),
      ],
    },
    workouts: {
      title: tr("Workouts & Progression", "ವ್ಯಾಯಾಮ ಮತ್ತು ಪ್ರಗತಿ", "वर्कआउट और प्रगति"),
      subtitle: tr(
        "Sign in with Google to log workouts, track PRs, and save reusable gym templates.",
        "ವ್ಯಾಯಾಮ ದಾಖಲಿಸಲು, PR ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಮತ್ತು ಜಿಮ್ ಟೆಂಪ್ಲೇಟ್‌ಗಳನ್ನು ಉಳಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "वर्कआउट लॉग करने, पीआर ट्रैक करने और जिम टेम्पलेट सहेजने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to log workouts and track exercise progress",
        "ವ್ಯಾಯಾಮ ದಾಖಲಿಸಲು ಮತ್ತು ಪ್ರಗತಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "वर्कआउट लॉग करने और प्रगति ट्रैक करने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Log quick sessions or full sets/reps/weights with last-session and PR hints inline.",
          "ಸೆಟ್‌ಗಳು, ರೆಪ್ಸ್ ಮತ್ತು ತೂಕದೊಂದಿಗೆ ಸಂಪೂರ್ಣ ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ.",
          "सेट्स, रेप्स और वज़न के साथ पूरा वर्कआउट सत्र लॉग करें।"
        ),
        tr(
          "Built-in rest timer (60s / 90s / 120s) right inside the workout logger.",
          "ವ್ಯಾಯಾಮ ಲಾಗರ್ ಒಳಗೆಯೇ ವಿಶ್ರಾಂತಿ ಟೈಮರ್ (60s / 90s / 120s).",
          "वर्कआउट लॉगर के अंदर ही इन-बिल्ट रेस्ट टाइमर (60s / 90s / 120s)।"
        ),
        tr(
          "Track exercise progression charts and weekly strength targets.",
          "ವ್ಯಾಯಾಮ ಪ್ರಗತಿ ಚಾರ್ಟ್‌ಗಳು ಮತ್ತು ವಾರದ ಸ್ಟ್ರೆಂತ್ ಗುರಿಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
          "व्यायाम प्रगति चार्ट और साप्ताहिक स्ट्रेंथ लक्ष्य ट्रैक करें।"
        ),
      ],
    },
    supplements: {
      title: tr("Supplements & Refill Alerts", "ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು ಮತ್ತು ರೀಫಿಲ್ ಸೂಚನೆಗಳು", "सप्लीमेंट्स और रीफिल अलर्ट"),
      subtitle: tr(
        "Sign in with Google to track daily supplements, schedules, and bottle refill counts.",
        "ದೈನಂದಿನ ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು, ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ರೀಫಿಲ್ ಎಣಿಕೆಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "दैनिक सप्लीमेंट्स, शेड्यूल और बोतल रीफिल गिनती ट्रैक करने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to track supplements and schedules",
        "ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು ಮತ್ತು ವೇಳಾಪಟ್ಟಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "सप्लीमेंट्स और शेड्यूल ट्रैक करने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Track daily vitamins, whey, creatine, or minerals with scheduled reminders.",
          "ವಿಟಮಿನ್‌ಗಳು, ವೇ ಪ್ರೋಟೀನ್, ಕ್ರಿಯೇಟಿನ್ ಅಥವಾ ಖನಿಜಗಳನ್ನು ನಿಗದಿತ ಜ್ಞಾಪನೆಗಳೊಂದಿಗೆ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
          "विटामिन, व्हे, क्रिएटिन या मिनरल्स को निर्धारित रिमाइंडर के साथ ट्रैक करें।"
        ),
        tr(
          "Automatic servings-remaining countdown and one-tap add to your grocery list.",
          "ಬಾಕಿ ಇರುವ ಸರ್ವಿಂಗ್ ಎಣಿಕೆ ಮತ್ತು ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ದಿನಸಿ ಪಟ್ಟಿಗೆ ಸೇರಿಸಿ.",
          "बाकी सर्विंग की ऑटो गिनती और एक टैप में किराना सूची में जोड़ें।"
        ),
      ],
    },
    pantry: {
      title: tr("Pantry, Grocery & Food Budget", "ಪ್ಯಾಂಟ್ರಿ, ದಿನಸಿ ಮತ್ತು ಆಹಾರ ಬಜೆಟ್", "पैंट्री, किराना और भोजन बजट"),
      subtitle: tr(
        "Sign in with Google to track room stock, expiry reminders, and monthly food spend.",
        "ರೂಮ್ ದಾಸ್ತಾನು, ಅವಧಿ ಜ್ಞಾಪನೆಗಳು ಮತ್ತು ತಿಂಗಳ ಆಹಾರ ಖರ್ಚು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "कमरे का स्टॉक, एक्सपायरी रिमाइंडर और मासिक भोजन खर्च ट्रैक करने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to manage your pantry and food budget",
        "ಪ್ಯಾಂಟ್ರಿ ಮತ್ತು ಆಹಾರ ಬಜೆಟ್ ನಿರ್ವಹಿಸಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "पैंट्री और भोजन बजट प्रबंधित करने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Track PG/hostel pantry stock with low-stock and expiry alerts.",
          "ಕಡಿಮೆ ದಾಸ್ತಾನು ಮತ್ತು ಅವಧಿ ಮುಗಿಯುವ ಸೂಚನೆಗಳೊಂದಿಗೆ ಪಿಜಿ/ಹಾಸ್ಟೆಲ್ ಪ್ಯಾಂಟ್ರಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
          "कम स्टॉक और एक्सपायरी अलर्ट के साथ पीजी/हॉस्टल पैंट्री ट्रैक करें।"
        ),
        tr(
          "Log food expenses against your optional monthly ₹ budget.",
          "ನಿಮ್ಮ ಐಚ್ಛಿಕ ತಿಂಗಳ ₹ ಬಜೆಟ್‌ಗೆ ಅನುಗುಣವಾಗಿ ಆಹಾರ ಖರ್ಚು ದಾಖಲಿಸಿ.",
          "अपने वैकल्पिक मासिक ₹ बजट के अनुसार भोजन खर्च लॉग करें।"
        ),
        tr(
          "Expiring pantry items automatically boost matching ideas in 'What to eat next'.",
          "ಅವಧಿ ಮುಗಿಯಲಿರುವ ಪ್ಯಾಂಟ್ರಿ ಪದಾರ್ಥಗಳಿಗೆ 'ಮುಂದೆ ಏನು ತಿನ್ನಬೇಕು' ಪಟ್ಟಿಯಲ್ಲಿ ಆದ್ಯತೆ ಸಿಗುತ್ತದೆ.",
          "जल्द एक्सपायर होने वाले पैंट्री आइटम 'आगे क्या खाएँ' सुझावों में ऊपर आते हैं।"
        ),
      ],
    },
    insights: {
      title: tr("Weekly & Monthly Insights", "ವಾರದ ಮತ್ತು ತಿಂಗಳ ಒಳನೋಟಗಳು", "साप्ताहिक और मासिक विश्लेषण"),
      subtitle: tr(
        "Sign in with Google to unlock trend charts, pattern insights, CSV/JSON export, and printable reports.",
        "ಟ್ರೆಂಡ್ ಚಾರ್ಟ್‌ಗಳು, ದಿನಚರಿ ಮಾದರಿಗಳು, CSV/JSON ರಫ್ತು ಮತ್ತು ಪ್ರಿಂಟ್ ವರದಿಗಳನ್ನು ನೋಡಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "ट्रेंड चार्ट, पैटर्न विश्लेषण, CSV/JSON निर्यात और प्रिंट रिपोर्ट देखने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to view personal insights and reports",
        "ವೈಯಕ್ತಿಕ ಒಳನೋಟಗಳು ಮತ್ತು ವರದಿಗಳನ್ನು ನೋಡಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "व्यक्तिगत विश्लेषण और रिपोर्ट देखने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Modular weekly and monthly summaries across habits, protein, hydration, sleep, and spend.",
          "ಅಭ್ಯಾಸ, ಪ್ರೋಟೀನ್, ನೀರು, ನಿದ್ರೆ ಮತ್ತು ಖರ್ಚಿನ ವಾರದ ಹಾಗೂ ತಿಂಗಳ ಸಾರಾಂಶ.",
          "आदतों, प्रोटीन, पानी, नींद और खर्च का साप्ताहिक और मासिक सारांश।"
        ),
        tr(
          "Descriptive pattern explorer & gentle weekly reflection journal with zero streak guilt.",
          "ದಿನಚರಿ ಮಾದರಿ ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ಒತ್ತಡರಹಿತ ವಾರದ ಚಿಂತನೆ.",
          "पैटर्न एक्सप्लोरर और बिना किसी दबाव के साप्ताहिक चिंतन डायरी।"
        ),
        tr(
          "Export JSON, CSV, or print / save a clean PDF summary anytime.",
          "ಯಾವಾಗ ಬೇಕಾದರೂ JSON, CSV ರಫ್ತು ಮಾಡಿ ಅಥವಾ ಸ್ವಚ್ಛ PDF ಸಾರಾಂಶ ಮುದ್ರಿಸಿ.",
          "कभी भी JSON, CSV निर्यात करें या साफ PDF सारांश प्रिंट करें।"
        ),
      ],
    },
    settings: {
      title: tr("Profile, Targets & Privacy", "ಪ್ರೊಫೈಲ್, ಗುರಿಗಳು ಮತ್ತು ಗೌಪ್ಯತೆ", "प्रोफ़ाइल, लक्ष्य और गोपनीयता"),
      subtitle: tr(
        "Sign in with Google to save your profile, customize nutrition targets, and manage backups.",
        "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಉಳಿಸಲು, ಪೌಷ್ಟಿಕಾಂಶ ಗುರಿ ಬದಲಿಸಲು ಮತ್ತು ಬ್ಯಾಕಪ್ ನಿರ್ವಹಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
        "प्रोफ़ाइल सहेजने, पोषण लक्ष्य बदलने और बैकअप प्रबंधित करने के लिए Google से साइन इन करें।"
      ),
      cardHeading: tr(
        "Google sign-in required to save profile and nutrition target settings",
        "ಪ್ರೊಫೈಲ್ ಮತ್ತು ಗುರಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಉಳಿಸಲು Google ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ",
        "प्रोफ़ाइल और लक्ष्य सेटिंग्स सहेजने के लिए Google साइन-इन आवश्यक है"
      ),
      highlights: [
        tr(
          "Adjust height, activity level, diet type, allergies, and living setup anytime.",
          "ಎತ್ತರ, ಚಟುವಟಿಕೆಯ ಮಟ್ಟ, ಆಹಾರ ಪದ್ಧತಿ ಮತ್ತು ವಾಸದ ವ್ಯವಸ್ಥೆಯನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ನವೀಕರಿಸಿ.",
          "ऊँचाई, गतिविधि स्तर, आहार प्रकार और रहने की व्यवस्था कभी भी बदलें।"
        ),
        tr(
          "Customize daily protein (with quick g/kg presets), calories, fibre, and water targets.",
          "ದೈನಂದಿನ ಪ್ರೋಟೀನ್, ಕ್ಯಾಲೋರಿ, ಫೈಬರ್ ಮತ್ತು ನೀರಿನ ಗುರಿಗಳನ್ನು ಹೊಂದಿಸಿ.",
          "दैनिक प्रोटीन, कैलोरी, फाइबर और पानी के लक्ष्य अपनी पसंद से सेट करें।"
        ),
        tr(
          "Export or restore JSON backups, or permanently delete your account anytime.",
          "JSON ಬ್ಯಾಕಪ್ ರಫ್ತು/ಮರುಸ್ಥಾಪನೆ ಮಾಡಿ ಅಥವಾ ಖಾತೆಯನ್ನು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ.",
          "JSON बैकअप निर्यात/पुनर्स्थापित करें या कभी भी अपना खाता स्थायी रूप से हटाएँ।"
        ),
      ],
    },
  };

  const copy = localizedViewCopy[view];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{copy.subtitle}</p>
        </div>
        <HelpGuideButton
          ariaLabel={`Guide for ${copy.title}`}
          label={tr("How it works", "ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ", "यह कैसे काम करता है")}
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
                {copy.cardHeading}
              </h2>
              <Badge tone="neutral">
                {tr("Private to your account", "ನಿಮ್ಮ ಖಾತೆಗೆ ಮಾತ್ರ ಖಾಸಗಿ", "आपके खाते के लिए निजी")}
              </Badge>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              {tr(
                "Personal meal logs, body metrics, and watch sync data are stored privately under your Gmail account so they never mix with anyone else's data.",
                "ವೈಯಕ್ತಿಕ ಊಟದ ದಾಖಲೆಗಳು, ದೇಹದ ಅಳತೆಗಳು ಮತ್ತು ವಾಚ್ ಡೇಟಾ ನಿಮ್ಮ Gmail ಖಾತೆಯಲ್ಲಿ ಖಾಸಗಿಯಾಗಿ ಉಳಿಯುತ್ತವೆ.",
                "व्यक्तिगत भोजन लॉग, शरीर के माप और स्मार्टवॉच डेटा आपके Gmail खाते में पूरी तरह निजी रूप से सुरक्षित रहते हैं।"
              )}
            </p>
          </div>
        </div>

        <ul className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 p-4 text-sm text-[var(--text-secondary)]">
          {copy.highlights.map((item) => (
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
            {t("auth.signInGoogle")}
          </a>
          <Link
            to="/onboarding"
            className="inline-flex min-h-[46px] items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
          >
            <CalendarClock className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
            {tr("Try target calculator", "ಗುರಿ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ಪ್ರಯತ್ನಿಸಿ", "लक्ष्य कैलकुलेटर आज़माएँ")}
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

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <LazyGuidedWorkoutsSection
          activeSubTab={subTab}
          guestMode
          onRequireAuth={(action) => setGateAction(action)}
          onManualLogClick={() => setGateAction("log a finished workout")}
        />
      </Suspense>

      <GuestSignInSheet
        open={Boolean(gateAction)}
        onClose={() => setGateAction(null)}
        actionLabel={gateAction ?? "save your workout plan and logs"}
      />
    </div>
  );
}

