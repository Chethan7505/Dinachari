import { useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { ApiError, fetchMe, logout, type AuthUser } from "./lib/api";

function LandingPage() {
  const [searchParams] = useSearchParams();
  const errorParam = searchParams.get("error");
  const [checkingSession, setCheckingSession] = useState(true);
  const [signedInUser, setSignedInUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((data) => {
        if (active) setSignedInUser(data.user);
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
    return <Navigate to="/app" replace />;
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-teal-700 text-lg font-semibold text-white">
            D
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Dinachari
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Simple daily routine, nutrition, and habit tracking.
          </p>
        </div>

        {errorParam && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            Sign-in was cancelled or failed ({errorParam}). Please try again.
          </div>
        )}

        <a
          href="/api/auth/google"
          className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-xs transition hover:bg-slate-50 active:bg-slate-100"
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
          <p className="mt-3 text-center text-xs text-slate-400">
            Checking session…
          </p>
        )}
      </div>
    </main>
  );
}

function ProtectedAppPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "ready" | "unauthenticated" | "error">("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadSession = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);
    try {
      const data = await fetchMe();
      setUser(data.user);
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
    return (
      <main className="flex min-h-dvh items-center justify-center px-5">
        <div className="text-sm text-slate-600">Loading your account…</div>
      </main>
    );
  }

  if (status === "error" || !user) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-5">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-red-700">{errorMessage ?? "Something went wrong."}</p>
          <button
            type="button"
            onClick={() => void loadSession()}
            className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">
          Hello, {user.name}
        </h1>
        <p className="mt-1 text-sm text-slate-500">{user.email}</p>

        {errorMessage && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="mt-6 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
        >
          {loggingOut ? "Logging out…" : "Log out"}
        </button>
      </div>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/app" element={<ProtectedAppPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
