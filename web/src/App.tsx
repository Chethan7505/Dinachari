import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ThemeToggle, useThemePreference } from "./components/ThemeToggle";
import { Button, Card, Skeleton } from "./components/ui";
import {
  ApiError,
  fetchMe,
  fetchProfile,
  logout,
  type AuthUser,
  type UserProfile,
} from "./lib/api";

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
  const [searchParams] = useSearchParams();
  const errorParam = searchParams.get("error");
  const [checkingSession, setCheckingSession] = useState(true);
  const [signedInUser, setSignedInUser] = useState<AuthUser | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((data) => {
        if (active) {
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
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-primary)]">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <Card padding="lg" className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)] text-lg font-semibold text-white">
            D
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Dinachari</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Simple daily routine, nutrition, and habit tracking.
          </p>
        </div>

        {errorParam && (
          <div
            role="alert"
            className="mb-4 rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3.5 py-2.5 text-sm text-[var(--danger)]"
          >
            Sign-in was cancelled or failed ({errorParam}). Please try again.
          </div>
        )}

        <a
          href="/api/auth/google"
          className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] shadow-xs transition hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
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
          Continue with Google
        </a>

        {checkingSession && (
          <p className="mt-3 text-center text-xs text-[var(--text-muted)]">Checking session…</p>
        )}
      </Card>
    </main>
  );
}

function OnboardingRoute() {
  const [status, setStatus] = useState<"loading" | "ready" | "unauthenticated" | "error">("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);
    try {
      const me = await fetchMe();
      setUser(me.user);
      try {
        const full = await fetchProfile();
        setProfile(full.profile);
      } catch {
        setProfile(me.profile);
      }
      setStatus("ready");
    } catch (err) {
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

  if (status === "error" || !user) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-5">
        <Card className="w-full max-w-sm text-center">
          <p className="text-sm text-[var(--danger)]">{errorMessage ?? "Something went wrong."}</p>
          <Button className="mt-4" onClick={() => void load()}>
            Try again
          </Button>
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
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "ready" | "unauthenticated" | "error">("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadSession = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);
    try {
      const data = await fetchMe();
      setUser(data.user);
      setProfile(data.profile);
      setStatus("ready");
    } catch (err) {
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

  if (status === "error" || !user) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-5">
        <Card className="w-full max-w-sm text-center">
          <p className="text-sm text-[var(--danger)]">{errorMessage ?? "Something went wrong."}</p>
          <Button className="mt-4" onClick={() => void loadSession()}>
            Try again
          </Button>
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
  );
}

export default App;
