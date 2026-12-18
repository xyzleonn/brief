"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Archive,
  Bookmark,
  Compass,
  KeyRound,
  Menu,
  Newspaper,
  Radar,
  Settings,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NotificationInbox } from "./notification-inbox";
import { ThemeToggle } from "./theme-toggle";
import { PwaRegister } from "./pwa-register";

interface AppShellProps {
  children: React.ReactNode;
  isGuest?: boolean;
  userName?: string;
  activeMonitoringCount?: number;
  unreadNotificationCount?: number;
  nextBriefingLabel?: string;
  nextBriefingCountdown?: string;
}

const NAV_ITEMS = [
  { href: "/", label: "Heute", icon: Newspaper },
  { href: "/entdecken", label: "Entdecken", icon: Compass },
  { href: "/monitoring", label: "Monitoring", icon: Radar },
  { href: "/archiv", label: "Archiv", icon: Archive },
  { href: "/lesezeichen", label: "Lesezeichen", icon: Bookmark },
  { href: "/einstellungen", label: "Einstellungen", icon: Settings },
] as const;

export function AppShell({
  children,
  isGuest = false,
  userName,
  activeMonitoringCount = 0,
  unreadNotificationCount = 0,
  nextBriefingLabel = "Morgen-Briefing",
  nextBriefingCountdown = "08:00",
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = moreDialogRef.current;
    if (!dialog) return;
    if (moreOpen && !dialog.open) {
      dialog.showModal();
    } else if (!moreOpen && dialog.open) {
      dialog.close();
    }
  }, [moreOpen]);

  // Legacy ?token= links redirect to /konto#token=... (explicit confirmation required,
  // avoiding silent Login-CSRF / session fixation and stripping token from URL/history).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get("token");
    if (tokenParam && tokenParam.startsWith("tl_")) {
      params.delete("token");
      const cleanUrl =
        window.location.pathname +
        (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", cleanUrl);
      router.push(`/konto#token=${encodeURIComponent(tokenParam)}`);
    }
  }, [router]);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] md:flex">
      <PwaRegister />

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-[252px] md:shrink-0 md:flex-col md:justify-between md:border-r md:border-[var(--border-hairline)] md:bg-[var(--bg-surface)] md:px-4 md:py-6 md:sticky md:top-0 md:h-screen">
        <div>
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/"
              className="inline-flex items-baseline px-2.5 py-1 text-[28px] font-semibold tracking-tight font-editorial"
            >
              tageslage<span className="text-[var(--status-update)]">.</span>
            </Link>
            {!isGuest && (
              <NotificationInbox
                initialUnreadCount={unreadNotificationCount}
                compact
              />
            )}
          </div>

          <nav aria-label="Hauptnavigation" className="mt-8 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between rounded-lg px-2.5 py-2 text-[14px] font-medium transition-colors",
                    active
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]",
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 stroke-[1.75]" />
                    <span>{item.label}</span>
                  </span>
                  {item.href === "/monitoring" && activeMonitoringCount > 0 && (
                    <span className="tabular-nums rounded border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {activeMonitoringCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="mt-6 border-t border-[var(--border-hairline)] pt-3">
            <Link
              href="/willkommen"
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] font-medium transition-colors",
                isActive("/willkommen")
                  ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]",
              )}
            >
              <SlidersHorizontal className="h-4 w-4 stroke-[1.75]" />
              <span>Themen wählen</span>
            </Link>
          </div>
        </div>

        <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4 px-1">
          <div>
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Nächstes Briefing
            </p>
            <p className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">
              {nextBriefingLabel}
            </p>
            <p className="tabular-nums text-[11px] text-[var(--text-secondary)]">
              {nextBriefingCountdown}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Link
              href="/konto"
              className="inline-flex min-w-0 items-center gap-1.5 truncate rounded-md border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {isGuest ? "Sync-Token" : userName || "Konto"}
              </span>
            </Link>
            <ThemeToggle compact isGuest={isGuest} />
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="pt-safe sticky top-0 z-30 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/90 px-4 py-3 backdrop-blur-md md:hidden">
        <Link
          href="/"
          className="font-editorial text-2xl font-semibold tracking-tight"
        >
          tageslage<span className="text-[var(--status-update)]">.</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="tabular-nums rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {nextBriefingLabel.split(" ")[0]} · {nextBriefingCountdown}
          </span>
          {!isGuest && (
            <NotificationInbox
              initialUnreadCount={unreadNotificationCount}
              compact
            />
          )}
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 pb-24 focus-visible:outline-2 focus-visible:outline-[var(--text-primary)] md:pb-14">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6 md:px-10 md:py-10">
          <div className="flex-1">{children}</div>
          <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4 text-[11px] text-[var(--text-muted)]">
            <span>tageslage. · Quellenbasierte Nachrichten ohne Paywall-Umgehung</span>
            <div className="flex items-center gap-3">
              <Link href="/entdecken" className="hover:text-[var(--text-primary)]">
                Quellen & Radar
              </Link>
              <Link href="/einstellungen" className="hover:text-[var(--text-primary)]">
                Einstellungen
              </Link>
            </div>
          </footer>
        </div>
      </main>

      {/* Mobile "Mehr" Native <dialog> Drawer */}
      <dialog
        ref={moreDialogRef}
        aria-label="Weitere Bereiche"
        onClose={() => setMoreOpen(false)}
        onClick={(e) => {
          if (e.target === moreDialogRef.current) setMoreOpen(false);
        }}
        className="m-0 mt-auto w-full max-w-none rounded-t-xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] backdrop:bg-black/40 backdrop:backdrop-blur-[2px] md:hidden"
      >
        <div className="pb-safe p-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="font-editorial text-lg font-medium">Mehr</span>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              aria-label="Menü schließen"
              className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1">
            <Link
              href="/willkommen"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-[var(--bg-subtle)]"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Themen wählen</span>
            </Link>
            <Link
              href="/konto"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-[var(--bg-subtle)]"
            >
              <KeyRound className="h-4 w-4" />
              <span>{isGuest ? "Sync-Token erstellen" : `Konto · ${userName || "Aktiv"}`}</span>
            </Link>
            <Link
              href="/lesezeichen"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Bookmark className="h-4 w-4" />
              <span>Lesezeichen</span>
            </Link>
            <Link
              href="/einstellungen"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Settings className="h-4 w-4" />
              <span>Einstellungen & System</span>
            </Link>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
            <span className="text-xs text-[var(--text-secondary)]">
              Darstellung
            </span>
            <ThemeToggle compact isGuest={isGuest} />
          </div>
        </div>
      </dialog>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                  active
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]",
                )}
              >
                <Icon className="h-[18px] w-[18px] stroke-[1.75]" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
              isActive("/lesezeichen") || isActive("/einstellungen")
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-muted)]",
            )}
          >
            <Menu className="h-[18px] w-[18px] stroke-[1.75]" />
            <span>Mehr</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
