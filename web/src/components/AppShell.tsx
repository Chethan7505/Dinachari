import { Dumbbell, HeartPulse, Home, LogOut, MoreHorizontal, Package, Pill, RefreshCw, Settings, TrendingUp, User as UserIcon, Utensils, UtensilsCrossed, WifiOff } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import type { AuthUser } from "../lib/api";
import { flushOfflineQueue, getOfflineQueueAsync } from "../lib/offlineQueue";
import { ThemeToggle } from "./ThemeToggle";
import { Sheet } from "./ui";

export interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/app", label: "Home", icon: Home },
  { to: "/meals", label: "Meals", icon: UtensilsCrossed },
  { to: "/health", label: "Health", icon: HeartPulse },
  { to: "/workouts", label: "Workouts", icon: Dumbbell },
  { to: "/supplements", label: "Supplements", icon: Pill },
  { to: "/pantry", label: "Pantry & Budget", icon: Package },
  { to: "/insights", label: "Insights", icon: TrendingUp },
  { to: "/foods", label: "Foods", icon: Utensils },
  { to: "/settings", label: "Settings", icon: Settings },
];

interface AppShellProps {
  user: AuthUser;
  onLogout: () => void;
  loggingOut?: boolean;
  children: ReactNode;
}

export function AppShell({ user, onLogout, loggingOut = false, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshCount = () => {
      void getOfflineQueueAsync().then((items) => setPendingSyncCount(items.length));
    };

    refreshCount();
    void flushOfflineQueue().then(() => refreshCount());

    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue().then(() => refreshCount());
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("dinachari:offline-queue-changed", refreshCount);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("dinachari:offline-queue-changed", refreshCount);
    };
  }, []);

  async function handleManualSync() {
    setSyncing(true);
    try {
      const res = await flushOfflineQueue();
      setPendingSyncCount(res.remaining);
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const showNav = NAV_ITEMS.length >= 2;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
          <Link
            to="/app"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-semibold text-white">
              D
            </span>
            <span className="text-lg font-semibold tracking-tight">Dinachari</span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <UserIcon className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span className="hidden max-w-[120px] truncate sm:inline">{user.name}</span>
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-52 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-lg"
                >
                  <div className="border-b border-[var(--border-subtle)] px-3 py-2">
                    <div className="truncate text-sm font-medium">{user.name}</div>
                    <div className="truncate text-xs text-[var(--text-muted)]">{user.email}</div>
                  </div>
                  <Link
                    to="/settings"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="mt-1 flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                  >
                    <Settings className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                    Settings
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loggingOut}
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-55"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {loggingOut ? "Logging out…" : "Log out"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-5xl">
        {/* Desktop left sidebar */}
        {showNav && (
          <aside
            aria-label="Primary navigation"
            className="hidden w-56 shrink-0 border-r border-[var(--border-subtle)] px-3 py-6 md:block"
          >
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition ${
                        isActive
                          ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </aside>
        )}

        {/* Main content */}
        <main className="w-full flex-1 px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-10">
          <div className="mx-auto max-w-2xl">
            {(!isOnline || pendingSyncCount > 0) && (
              <div
                role="status"
                className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-secondary)]"
              >
                <div className="flex items-center gap-2">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {!isOnline
                      ? "Offline — changes will sync when reconnected"
                      : `${pendingSyncCount} pending change(s) waiting to sync`}
                    {!isOnline && pendingSyncCount > 0 ? ` (${pendingSyncCount} queued)` : ""}
                  </span>
                </div>
                {isOnline && pendingSyncCount > 0 && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleManualSync()}
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
                    {syncing ? "Syncing..." : "Sync now"}
                  </button>
                )}
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* Mobile bottom tab bar — max 5 items; overflow goes into "More" sheet */}
      {showNav && (() => {
        const hasOverflow = NAV_ITEMS.length > 5;
        const primaryItems = hasOverflow ? NAV_ITEMS.slice(0, 4) : NAV_ITEMS;
        const overflowItems = hasOverflow ? NAV_ITEMS.slice(4) : [];
        const colCount = primaryItems.length + (hasOverflow ? 1 : 0);

        return (
          <>
            <nav
              aria-label="Mobile navigation"
              className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs md:hidden"
            >
              <div
                className="grid"
                style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
              >
                {primaryItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium transition ${
                          isActive ? "text-[var(--accent-ink)]" : "text-[var(--text-muted)]"
                        }`
                      }
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
                {hasOverflow && (
                  <button
                    type="button"
                    onClick={() => setMoreOpen(true)}
                    aria-expanded={moreOpen}
                    className="flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                  >
                    <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                    <span>More</span>
                  </button>
                )}
              </div>
            </nav>

            {hasOverflow && (
              <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
                <div className="space-y-1.5">
                  {overflowItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMoreOpen(false)}
                        className={({ isActive }) =>
                          `flex min-h-[48px] items-center gap-3 rounded-[var(--radius-control)] px-3.5 text-sm font-medium transition ${
                            isActive
                              ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                              : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                          }`
                        }
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </Sheet>
            )}
          </>
        );
      })()}
    </div>
  );
}
