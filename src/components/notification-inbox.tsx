"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  linkUrl: string;
  isRead: boolean;
  createdAtLabel: string;
}

export function NotificationInbox({
  initialUnreadCount = 0,
  compact = false,
}: {
  initialUnreadCount?: number;
  compact?: boolean;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [unreadOverride, setUnreadOverride] = useState<number | null>(null);
  const unreadCount = unreadOverride ?? initialUnreadCount;
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function loadNotifications() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) {
        setError("Benachrichtigungen konnten nicht geladen werden.");
        return;
      }
      const data = (await res.json()) as {
        unreadCount: number;
        items: NotificationItem[];
      };
      setItems(data.items ?? []);
      setUnreadOverride(data.unreadCount ?? 0);
    } catch {
      setError("Verbindungsfehler beim Laden.");
    } finally {
      setLoading(false);
    }
  }

  function handleOpen() {
    setOpen(true);
    void loadNotifications();
  }

  async function markAllRead() {
    const prevItems = items;
    const prevUnread = unreadOverride;
    setItems((curr) => curr.map((i) => ({ ...i, isRead: true })));
    setUnreadOverride(0);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!res.ok) {
        setItems(prevItems);
        setUnreadOverride(prevUnread);
      }
    } catch {
      setItems(prevItems);
      setUnreadOverride(prevUnread);
    }
  }

  async function openNotification(item: NotificationItem) {
    if (!item.isRead) {
      setItems((curr) =>
        curr.map((i) => (i.id === item.id ? { ...i, isRead: true } : i)),
      );
      setUnreadOverride((c) => Math.max(0, (c ?? initialUnreadCount) - 1));
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      }).catch(() => null);
    }
    setOpen(false);
    const target = item.linkUrl?.startsWith("/") ? item.linkUrl : "/";
    router.push(target);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label={
          unreadCount > 0
            ? `Mitteilungen (${unreadCount} ungelesen)`
            : "Mitteilungen öffnen"
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "relative inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
          compact ? "h-7 w-7" : "h-8 w-8",
        )}
      >
        <Bell className="h-3.5 w-3.5" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-update)] px-1 font-mono text-[10px] font-semibold leading-none text-white tabular-nums"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="inbox-dialog-title"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setOpen(false);
        }}
        className="m-auto w-[min(92vw,28rem)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2
              id="inbox-dialog-title"
              className="font-editorial text-lg font-medium"
            >
              Mitteilungen
            </h2>
            {unreadCount > 0 && (
              <span className="tabular-nums rounded border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                {unreadCount} neu
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Alle gelesen</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Mitteilungen schließen"
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[70vh] overflow-y-auto">
          {loading ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">
              Lade Mitteilungen …
            </p>
          ) : error ? (
            <p
              role="alert"
              className="p-6 text-center text-xs text-[var(--status-alert)]"
            >
              {error}
            </p>
          ) : items.length === 0 ? (
            <div className="p-8 text-center">
              <p className="font-editorial text-base font-medium">
                Keine neuen Mitteilungen
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Neue Briefings und verifizierte Monitoring-Änderungen erscheinen
                hier.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)]">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void openNotification(item)}
                    className={cn(
                      "flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]/60",
                      !item.isRead && "bg-[var(--bg-subtle)]/30",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                        item.isRead
                          ? "bg-transparent"
                          : "bg-[var(--status-update)]",
                      )}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        <span className="shrink-0 tabular-nums text-[11px] text-[var(--text-muted)]">
                          {item.createdAtLabel}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.body}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </dialog>
    </>
  );
}
