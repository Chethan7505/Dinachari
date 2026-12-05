import { AlertCircle, Dumbbell, HeartPulse, Home, LogOut, MoreHorizontal, Package, Pill, RefreshCw, Settings, TrendingUp, User as UserIcon, Utensils, UtensilsCrossed, WifiOff } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import type { AuthUser } from "../lib/api";
import {
  flushOfflineQueue,
  getOfflineQueueAsync,
  removeOfflineItemAsync,
  type OfflineQueueItem,
} from "../lib/offlineQueue";
import { BrandMark } from "./BrandMark";
import { GuestModeBanner } from "./GuestModeComponents";
import { ThemeToggle } from "./ThemeToggle";
import { Sheet } from "./ui";
import { LanguageSwitcher, useI18n, type TranslationKey } from "../lib/i18n";

export interface NavItem {
  to: string;
  label: string;
  labelKey?: TranslationKey;
  icon: typeof Home;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/app", label: "Home", labelKey: "nav.today", icon: Home },
  { to: "/meals", label: "Meals", labelKey: "nav.meals", icon: UtensilsCrossed },
  { to: "/health", label: "Health", labelKey: "nav.health", icon: HeartPulse },
  { to: "/workouts", label: "Workouts", labelKey: "nav.workouts", icon: Dumbbell },
  { to: "/supplements", label: "Supplements", labelKey: "nav.supplements", icon: Pill },
  { to: "/pantry", label: "Pantry & Budget", labelKey: "nav.inventory", icon: Package },
  { to: "/insights", label: "Insights", labelKey: "nav.insights", icon: TrendingUp },
  { to: "/foods", label: "Foods", labelKey: "nav.foods", icon: Utensils },
  { to: "/settings", label: "Settings", labelKey: "nav.settings", icon: Settings },
];

interface AppShellProps {
  user: AuthUser;
  onLogout: () => void;
  loggingOut?: boolean;
  isGuest?: boolean;
  children: ReactNode;
}

export function AppShell({
  user,
  onLogout,
  loggingOut = false,
  isGuest = false,
  children,
}: AppShellProps) {
  const location = useLocation();
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [queueSheetOpen, setQueueSheetOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [queueItems, setQueueItems] = useState<OfflineQueueItem[]>([]);
  const [authRequired, setAuthRequired] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshQueue = () => {
      void getOfflineQueueAsync().then((items) => setQueueItems(items));
    };

    if (isGuest) return;
    refreshQueue();
    void flushOfflineQueue().then((res) => {
      setAuthRequired(res.authRequired);
      refreshQueue();
    });

    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue().then((res) => {
        setAuthRequired(res.authRequired);
        refreshQueue();
      });
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("dinachari:offline-queue-changed", refreshQueue);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("dinachari:offline-queue-changed", refreshQueue);
    };
  }, [isGuest]);

  async function handleManualSync() {
    setSyncing(true);
    try {
      const res = await flushOfflineQueue();
      setAuthRequired(res.authRequired);
      const items = await getOfflineQueueAsync();
      setQueueItems(items);
    } finally {
      setSyncing(false);
    }
  }

  async function handleDiscardFailedItem(id: string) {
    await removeOfflineItemAsync(id);
    const items = await getOfflineQueueAsync();
    setQueueItems(items);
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
  const pendingItems = queueItems.filter((i) => i.status !== "FAILED");
  const failedItems = queueItems.filter((i) => i.status === "FAILED");
  const totalQueueCount = queueItems.length;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Top header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 md:h-16 md:px-6">
          <Link
            to="/app"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <BrandMark size="sm" />
            <span className="font-display text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              {t("brand.name")}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <LanguageSwitcher compact />
            </div>
            <ThemeToggle />

            {isGuest ? (
              <a
                href="/api/auth/google"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 text-xs font-medium text-white shadow-xs transition hover:bg-[var(--accent-hover)] sm:text-sm"
              >
                {t("auth.signInGoogle")}
              </a>
            ) : (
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
                  <span className="hidden max-w-[140px] truncate sm:inline">{user.name}</span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-lg"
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
                      {t("nav.settings")}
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
                      {loggingOut ? t("common.loading") : t("nav.signOut")}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl">
        {/* Desktop left sidebar */}
        {showNav && (
          <aside
            aria-label="Primary navigation"
            className="hidden w-60 shrink-0 border-r border-[var(--border-subtle)] px-3.5 py-6 md:block print:hidden"
          >
            <nav className="sticky top-22 space-y-1">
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
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.labelKey ? t(item.labelKey) : item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </aside>
        )}

        {/* Main content */}
        <main id="main-content" className="w-full min-w-0 flex-1 px-4 py-5 pb-24 md:px-8 md:py-8 md:pb-12 print:p-0">
          <div className="mx-auto max-w-5xl">
            {isGuest && <GuestModeBanner onExit={onLogout} />}
            {!isGuest && (!isOnline || totalQueueCount > 0) && (
              <div
                role="status"
                className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs ${
                  failedItems.length > 0 || authRequired
                    ? "border-[var(--amber)]/40 bg-[var(--amber-soft)] text-[var(--amber-ink)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                }`}
              >
                <div className="flex items-center gap-2">
                  {failedItems.length > 0 || authRequired ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {!isOnline
                      ? "Offline — changes will sync when reconnected"
                      : authRequired
                        ? `Session expired — sign in again to sync ${pendingItems.length} queued change(s)`
                        : failedItems.length > 0 && pendingItems.length === 0
                          ? `${failedItems.length} queued change(s) could not sync`
                          : `${pendingItems.length} pending change(s) waiting to sync${
                              failedItems.length > 0 ? ` · ${failedItems.length} failed` : ""
                            }`}
                    {!isOnline && totalQueueCount > 0 ? ` (${totalQueueCount} queued)` : ""}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {failedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setQueueSheetOpen(true)}
                      className="font-medium underline"
                    >
                      Review failed
                    </button>
                  )}
                  {isOnline && pendingItems.length > 0 && (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void handleManualSync()}
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
                      {syncing ? "Syncing…" : "Sync now"}
                    </button>
                  )}
                </div>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* Failed offline queue review sheet */}
      <Sheet
        open={queueSheetOpen}
        onClose={() => setQueueSheetOpen(false)}
        title="Unsynced offline changes"
      >
        <div className="space-y-3">
          {failedItems.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No failed offline changes.</p>
          ) : (
            failedItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text-primary)]">{item.label}</div>
                  <div className="mt-0.5 text-xs text-[var(--danger)]">
                    {item.lastError ?? "Could not sync this change."}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDiscardFailedItem(item.id)}
                  className="shrink-0 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  Dismiss
                </button>
              </div>
            ))
          )}
        </div>
      </Sheet>

      {/* Mobile bottom tab bar — max 5 items; overflow goes into "More" sheet */}
      {showNav && (() => {
        const hasOverflow = NAV_ITEMS.length > 5;
        const primaryItems = hasOverflow ? NAV_ITEMS.slice(0, 4) : NAV_ITEMS;
        const overflowItems = hasOverflow ? NAV_ITEMS.slice(4) : [];
        const colCount = primaryItems.length + (hasOverflow ? 1 : 0);
        const isOverflowActive = overflowItems.some((item) =>
          location.pathname.startsWith(item.to)
        );

        return (
          <>
            <nav
              aria-label="Mobile navigation"
              className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs md:hidden print:hidden"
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
                      <span className="truncate max-w-[74px]">{item.labelKey ? t(item.labelKey) : item.label}</span>
                    </NavLink>
                  );
                })}
                {hasOverflow && (
                  <button
                    type="button"
                    onClick={() => setMoreOpen(true)}
                    aria-expanded={moreOpen}
                    aria-current={isOverflowActive ? "page" : undefined}
                    className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium transition ${
                      isOverflowActive
                        ? "text-[var(--accent-ink)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                    <span>{t("nav.more")}</span>
                  </button>
                )}
              </div>
            </nav>

            {hasOverflow && (
              <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title={t("nav.more")}>
                <div className="mb-3 flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 px-3 py-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {t("common.language")}
                  </span>
                  <LanguageSwitcher compact />
                </div>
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
                        <span>{item.labelKey ? t(item.labelKey) : item.label}</span>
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
