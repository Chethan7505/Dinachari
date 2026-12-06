import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { CalendarClock, CheckCircle2, Lock, Sparkles } from "lucide-react";
import { AppShell } from "./components/AppShell";
import { BrandMark } from "./components/BrandMark";
import { ThemeToggle, useThemePreference } from "./components/ThemeToggle";
import { Button, Card, Skeleton } from "./components/ui";
import { LanguageProvider, LanguageSwitcher, useI18n } from "./lib/i18n";
import {
  ApiError,
  fetchMe,
  fetchProfile,
  logout,
  type AuthUser,
  type UserProfile,
} from "./lib/api";
import {
  enterGuestMode,
  exitGuestMode,
  GUEST_AUTH_USER,
  isGuestMode,
} from "./lib/guestMode";

const LazyHomePage = lazy(() => import("./pages/HomePage"));
const LazyMealsPage = lazy(() => import("./pages/MealsPage"));
const LazyHealthPage = lazy(() => import("./pages/HealthPage"));
const LazyWorkoutsPage = lazy(() => import("./pages/WorkoutsPage"));
const LazySupplementsPage = lazy(() => import("./pages/SupplementsPage"));
const LazyPantryPage = lazy(() => import("./pages/PantryPage"));
const LazyFoodsPage = lazy(() => import("./pages/FoodsPage"));
const LazyInsightsPage = lazy(() => import("./pages/InsightsPage"));
const LazyOnboardingWizard = lazy(() => import("./pages/OnboardingWizard"));
const LazySettingsPage = lazy(() => import("./pages/SettingsPage"));
const LazyGuestHomeView = lazy(() =>
  import("./components/GuestModeComponents").then((m) => ({ default: m.GuestHomeView }))
);
const LazyGuestPreviewSection = lazy(() =>
  import("./components/GuestModeComponents").then((m) => ({ default: m.GuestPreviewSection }))
);
const LazyGuestWorkoutsView = lazy(() =>
  import("./components/GuestModeComponents").then((m) => ({ default: m.GuestWorkoutsView }))
);

function PageFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-5">
      <div className="w-full max-w-sm space-y-3">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

function LandingPage() {
  useThemePreference();
  const { t, tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const errorParam = searchParams.get("error");
  const [checkingSession, setCheckingSession] = useState(true);
  const [signedInUser, setSignedInUser] = useState<AuthUser | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const guestClickedRef = useRef(false);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((data) => {
        if (active && !guestClickedRef.current) {
          exitGuestMode();
          setSignedInUser(data.user);
          setNeedsOnboarding(!data.profile?.onboardingCompletedAt);
        }
      })
      .catch(() => {
        // Not signed in — stay on landing page
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!checkingSession && signedInUser) {
    return <Navigate to={needsOnboarding ? "/onboarding" : "/app"} replace />;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <BrandMark size="sm" />
          <span className="font-display text-lg font-semibold tracking-tight">
            {t("brand.name")}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-8 sm:px-8 lg:py-12">
        <div className="grid w-full items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Editorial copy & sign-in */}
          <div className="space-y-6 lg:col-span-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-ink)]">
                {tr(
                  "Personal daily rhythm · Indian & PG ready",
                  "ವೈಯಕ್ತಿಕ ದೈನಂದಿನ ದಿನಚರಿ · ಭಾರತೀಯ ಮತ್ತು ಪಿಜಿ ಸ್ನೇಹಿ",
                  "व्यक्तिगत दैनिक दिनचर्या · भारतीय व पीजी अनुकूल"
                )}
              </p>
              <h1 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight text-[var(--text-primary)] sm:text-5xl">
                {tr(
                  "A quieter way to keep your daily rhythm.",
                  "ನಿಮ್ಮ ದೈನಂದಿನ ದಿನಚರಿಯನ್ನು ಶಾಂತವಾಗಿ ನಿರ್ವಹಿಸುವ ಮಾರ್ಗ.",
                  "अपनी दैनिक दिनचर्या को शांत तरीके से संभालने का साधन।"
                )}
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-[var(--text-secondary)]">
                {t("brand.tagline")}
              </p>
            </div>

            {errorParam && (
              <div
                role="alert"
                className="max-w-md rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
              >
                {tr(
                  `Sign-in was cancelled or failed (${errorParam}). Please try again.`,
                  `ಸೈನ್-ಇನ್ ರದ್ದಾಗಿದೆ ಅಥವಾ ವಿಫಲವಾಗಿದೆ (${errorParam}). ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.`,
                  `साइन-इन रद्द हुआ या विफल रहा (${errorParam})। कृपया फिर से प्रयास करें।`
                )}
              </div>
            )}

            <div className="flex flex-col gap-3 sm:max-w-sm">
              <a
                href="/api/auth/google"
                className="flex min-h-[50px] w-full items-center justify-center gap-3 rounded-[var(--radius-control)] bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--accent-hover)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
                {t("auth.signInGoogle")}
              </a>
              <Button
                variant="secondary"
                size="lg"
                className="w-full"
                onClick={() => {
                  guestClickedRef.current = true;
                  enterGuestMode();
                  navigate("/app");
                }}
              >
                {t("auth.exploreGuest")}
              </Button>
              <p className="text-xs text-[var(--text-muted)]">
                {tr(
                  "Try the target calculator, guided workouts & Indian food library as a guest. Sign in with Google when you're ready to save meal & health logs.",
                  "ಅತಿಥಿಯಾಗಿ ಗುರಿ ಕ್ಯಾಲ್ಕುಲೇಟರ್, ವ್ಯಾಯಾಮ ಮಾರ್ಗದರ್ಶಿ ಮತ್ತು ಭಾರತೀಯ ಆಹಾರ ಕೋಶವನ್ನು ಪ್ರಯತ್ನಿಸಿ. ಊಟ ಮತ್ತು ಆರೋಗ್ಯ ದಾಖಲೆ ಉಳಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
                  "अतिथि के रूप में लक्ष्य कैलकुलेटर, गाइडेड वर्कआउट और भारतीय फूड लाइब्रेरी आज़माएँ। भोजन और स्वास्थ्य लॉग सहेजने के लिए Google से साइन इन करें।"
                )}
              </p>
              {checkingSession && (
                <p className="text-xs text-[var(--text-muted)]">
                  {tr("Checking existing session…", "ಸೆಷನ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…", "सत्र जाँचा जा रहा है…")}
                </p>
              )}
            </div>

            <dl className="grid gap-3 border-t border-[var(--border-subtle)] pt-5 text-sm sm:grid-cols-3">
              <div className="space-y-1">
                <dt className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <CalendarClock className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
                  {tr("PG Mess Menu", "ಪಿಜಿ ಮೆಸ್ ಮೆನು", "पीजी मेस मेनू")}
                </dt>
                <dd className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {tr(
                    "Save your repeating mess cycle and log meals in one tap.",
                    "ನಿಮ್ಮ ಪುನರಾವರ್ತಿತ ಮೆಸ್ ಮೆನು ಉಳಿಸಿ ಮತ್ತು ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ಊಟ ದಾಖಲಿಸಿ.",
                    "अपना साप्ताहिक मेस मेनू सहेजें और एक टैप में भोजन लॉग करें।"
                  )}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Sparkles className="h-4 w-4 text-[var(--secondary-ink)]" aria-hidden="true" />
                  {tr("Eat-Next Guide", "ಮುಂದೆ ಏನು ತಿನ್ನಬೇಕು", "आगे क्या खाएँ गाइड")}
                </dt>
                <dd className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {tr(
                    "Practical suggestions from your pantry, diet, and budget.",
                    "ನಿಮ್ಮ ಪ್ಯಾಂಟ್ರಿ, ಆಹಾರ ಪದ್ಧತಿ ಮತ್ತು ಬಜೆಟ್‌ಗೆ ತಕ್ಕ ಪ್ರಾಯೋಗಿಕ ಸಲಹೆಗಳು.",
                    "आपकी पैंट्री, आहार और बजट के अनुसार व्यावहारिक सुझाव।"
                  )}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Lock className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
                  {tr("Private & Calm", "ಖಾಸಗಿ ಮತ್ತು ಶಾಂತ", "निजी और शांत")}
                </dt>
                <dd className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {tr(
                    "Row-level isolated data, gentle copy, no streak guilt.",
                    "ಸುರಕ್ಷಿತ ಖಾಸಗಿ ಡೇಟಾ, ಶಾಂತ ವಿನ್ಯಾಸ, ಸ್ಟ್ರೀಕ್ ಒತ್ತಡವಿಲ್ಲ.",
                    "पूरी तरह निजी डेटा, शांत अनुभव, कोई स्ट्रीक दबाव नहीं।"
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {/* Architectural preview panel */}
          <div className="lg:col-span-6" aria-hidden="true">
            <Card padding="lg" className="relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {tr("Today's rhythm", "ಇಂದಿನ ದಿನಚರಿ", "आज की लय")}
                  </p>
                  <p className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    {tr("Steady morning pace", "ಸ್ಥಿರ ಬೆಳಗಿನ ವೇಗ", "सुबह की संतुलित शुरुआत")}
                  </p>
                </div>
                <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0">
                  <circle
                    cx="32"
                    cy="32"
                    r="25"
                    fill="none"
                    stroke="var(--bg-surface-muted)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="25"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="157"
                    strokeDashoffset="44"
                    transform="rotate(-90 32 32)"
                  />
                  <text
                    x="32"
                    y="36"
                    textAnchor="middle"
                    className="font-metric fill-[var(--text-primary)] text-[13px] font-semibold"
                  >
                    5/7
                  </text>
                </svg>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[var(--bg-surface-muted)]/70 p-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {tr("Protein", "ಪ್ರೋಟೀನ್", "प्रोटीन")}
                    </span>
                    <span className="font-metric text-xs text-[var(--text-muted)]">
                      {tr("approx.", "ಅಂದಾಜು", "लगभग")}
                    </span>
                  </div>
                  <p className="font-metric mt-1 text-lg font-semibold text-[var(--text-primary)]">
                    54 <span className="text-xs font-normal text-[var(--text-muted)]">/ 75 g</span>
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div className="h-full w-[72%] rounded-full bg-[var(--accent)]" />
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--bg-surface-muted)]/70 p-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {tr("Hydration", "ನೀರಿನ ಸೇವನೆ", "हाइड्रेशन")}
                    </span>
                    <span className="font-metric text-xs text-[var(--text-muted)]">72%</span>
                  </div>
                  <p className="font-metric mt-1 text-lg font-semibold text-[var(--text-primary)]">
                    1.8 <span className="text-xs font-normal text-[var(--text-muted)]">/ 2.5 L</span>
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div className="h-full w-[72%] rounded-full bg-[var(--secondary)]" />
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {tr("Today's PG menu", "ಇಂದಿನ ಪಿಜಿ ಮೆನು", "आज का पीजी मेनू")}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {tr("Week 1 · Thu", "ವಾರ 1 · ಗುರು", "सप्ताह 1 · गुरु")}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {tr("Chapati, Dal Tadka & Curd", "ಚಪಾತಿ, ದಾಲ್ ತಡ್ಕಾ ಮತ್ತು ಮೊಸರು", "चपाती, दाल तड़का और दही")}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {tr(
                        "Lunch · approx. 560 kcal · 21g protein",
                        "ಮಧ್ಯಾಹ್ನ · ಅಂದಾಜು 560 kcal · 21g ಪ್ರೋಟೀನ್",
                        "दोपहर · लगभग 560 kcal · 21g प्रोटीन"
                      )}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent-ink)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {tr("I ate this", "ಇದನ್ನು ತಿಂದೆ", "मैंने यह खाया")}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}

function OnboardingRoute() {
  const { tr } = useI18n();
  const [status, setStatus] = useState<
    "loading" | "ready" | "guest" | "unauthenticated" | "error"
  >(() => (isGuestMode() ? "guest" : "loading"));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const guestActive = isGuestMode();
    if (!guestActive) {
      setStatus("loading");
    }
    setErrorMessage(null);
    try {
      const me = await fetchMe();
      exitGuestMode();
      setUser(me.user);
      try {
        const full = await fetchProfile();
        setProfile(full.profile);
      } catch {
        setProfile(me.profile);
      }
      setStatus("ready");
    } catch (err) {
      if (isGuestMode()) {
        setStatus("guest");
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        setStatus("unauthenticated");
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : "Could not load your account");
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (status === "unauthenticated") {
    return <Navigate to="/" replace />;
  }

  if (status === "loading") {
    return <PageFallback />;
  }

  if (status === "guest") {
    return (
      <Suspense fallback={<PageFallback />}>
        <LazyOnboardingWizard
          user={GUEST_AUTH_USER}
          existingProfile={null}
          guestMode
          onCompleted={() => {}}
        />
      </Suspense>
    );
  }

  if (status === "error" || !user) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-5">
        <Card className="w-full max-w-sm text-center">
          <p className="text-sm text-[var(--danger)]">{errorMessage ?? "Something went wrong."}</p>
          <div className="mt-4 flex flex-col gap-2">
            <Button onClick={() => void load()}>
              {tr("Try again", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "फिर से कोशिश करें")}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                enterGuestMode();
                setStatus("guest");
              }}
            >
              {tr("Continue as Guest", "ಅತಿಥಿಯಾಗಿ ಮುಂದುವರಿಯಿರಿ", "अतिथि के रूप में जारी रखें")}
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <Suspense fallback={<PageFallback />}>
      <LazyOnboardingWizard
        user={user}
        existingProfile={profile}
        onCompleted={() => {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  onboardingCompletedAt: prev.onboardingCompletedAt ?? new Date().toISOString(),
                }
              : prev
          );
        }}
      />
    </Suspense>
  );
}

function AuthenticatedShellRoute({ view }: { view: "home" | "meals" | "health" | "workouts" | "supplements" | "pantry" | "foods" | "insights" | "settings" }) {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const [status, setStatus] = useState<
    "loading" | "ready" | "guest" | "unauthenticated" | "error"
  >(() => (isGuestMode() ? "guest" : "loading"));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadSession = useCallback(async () => {
    const guestActive = isGuestMode();
    if (!guestActive) {
      setStatus("loading");
    }
    setErrorMessage(null);
    try {
      const data = await fetchMe();
      exitGuestMode();
      setUser(data.user);
      setProfile(data.profile);
      setStatus("ready");
    } catch (err) {
      if (isGuestMode()) {
        setStatus("guest");
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        setStatus("unauthenticated");
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : "Could not load your account");
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  async function handleLogout() {
    if (status === "guest") {
      exitGuestMode();
      navigate("/", { replace: true });
      return;
    }
    setLoggingOut(true);
    setErrorMessage(null);
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Logout failed");
      setLoggingOut(false);
    }
  }

  if (status === "unauthenticated") {
    return <Navigate to="/" replace />;
  }

  if (status === "loading") {
    return <PageFallback />;
  }

  if (status === "guest") {
    return (
      <AppShell user={GUEST_AUTH_USER} isGuest onLogout={() => void handleLogout()}>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          {view === "home" ? (
            <LazyGuestHomeView />
          ) : view === "foods" ? (
            <LazyFoodsPage guestMode />
          ) : view === "workouts" ? (
            <LazyGuestWorkoutsView />
          ) : (
            <LazyGuestPreviewSection view={view} />
          )}
        </Suspense>
      </AppShell>
    );
  }

  if (status === "error" || !user) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-5">
        <Card className="w-full max-w-sm text-center">
          <p className="text-sm text-[var(--danger)]">{errorMessage ?? "Something went wrong."}</p>
          <div className="mt-4 flex flex-col gap-2">
            <Button onClick={() => void loadSession()}>
              {tr("Try again", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "फिर से कोशिश करें")}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                enterGuestMode();
                setStatus("guest");
              }}
            >
              {tr("Explore as Guest", "ಅತಿಥಿಯಾಗಿ ಅನ್ವೇಷಿಸಿ", "अतिथि के रूप में देखें")}
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  if (!profile?.onboardingCompletedAt) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <AppShell user={user} onLogout={() => void handleLogout()} loggingOut={loggingOut}>
      {errorMessage && (
        <p role="alert" className="mb-4 text-sm text-[var(--danger)]">
          {errorMessage}
        </p>
      )}

      {view === "home" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyHomePage user={user} />
        </Suspense>
      ) : view === "meals" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyMealsPage />
        </Suspense>
      ) : view === "health" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyHealthPage />
        </Suspense>
      ) : view === "workouts" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyWorkoutsPage />
        </Suspense>
      ) : view === "supplements" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazySupplementsPage />
        </Suspense>
      ) : view === "pantry" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyPantryPage />
        </Suspense>
      ) : view === "foods" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyFoodsPage />
        </Suspense>
      ) : view === "insights" ? (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyInsightsPage />
        </Suspense>
      ) : (
        <Suspense fallback={<Skeleton className="h-48 w-full" />}>
          <LazySettingsPage
            user={user}
            onUserUpdated={(patch) => setUser((prev) => (prev ? { ...prev, ...patch } : prev))}
            onLogout={() => void handleLogout()}
            loggingOut={loggingOut}
          />
        </Suspense>
      )}
    </AppShell>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/onboarding" element={<OnboardingRoute />} />
          <Route path="/app" element={<AuthenticatedShellRoute view="home" />} />
          <Route path="/meals" element={<AuthenticatedShellRoute view="meals" />} />
          <Route path="/health" element={<AuthenticatedShellRoute view="health" />} />
          <Route path="/workouts" element={<AuthenticatedShellRoute view="workouts" />} />
          <Route path="/supplements" element={<AuthenticatedShellRoute view="supplements" />} />
          <Route path="/pantry" element={<AuthenticatedShellRoute view="pantry" />} />
          <Route path="/foods" element={<AuthenticatedShellRoute view="foods" />} />
          <Route path="/insights" element={<AuthenticatedShellRoute view="insights" />} />
          <Route path="/settings" element={<AuthenticatedShellRoute view="settings" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  );
}

export default App;
