"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function MonitoringDetailActions({
  topicId,
  initialStatus,
  isGuest = false,
  isDefault = false,
}: {
  topicId: number;
  initialStatus: "active" | "paused" | "archived";
  isGuest?: boolean;
  isDefault?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [checking, setChecking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isGuest) {
    return (
      <Link
        href="/konto"
        className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        Sync-Token für eigene Steuerung
      </Link>
    );
  }

  async function updateStatus(next: "active" | "paused" | "archived") {
    const prev = status;
    setStatus(next);
    setError(null);
    try {
      const res = await fetch(`/api/monitoring/${topicId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        setStatus(prev);
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Status konnte nicht aktualisiert werden.");
        return;
      }
      router.refresh();
    } catch {
      setStatus(prev);
      setError("Netzwerkfehler beim Speichern.");
    }
  }

  async function checkNow() {
    setChecking(true);
    setError(null);
    try {
      const res = await fetch(`/api/monitoring/${topicId}/check`, {
        method: "POST",
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Prüfung fehlgeschlagen.");
        return;
      }
      router.refresh();
    } catch {
      setError("Netzwerkfehler bei der Prüfung.");
    } finally {
      setChecking(false);
    }
  }

  async function deleteTopic() {
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/monitoring/${topicId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Löschen fehlgeschlagen.");
        return;
      }
      router.push("/monitoring");
      router.refresh();
    } catch {
      setError("Netzwerkfehler beim Löschen.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Monitoring-Status"
          value={status}
          onChange={(e) =>
            updateStatus(e.target.value as "active" | "paused" | "archived")
          }
          className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium"
        >
          <option value="active">Aktiv</option>
          <option value="paused">Pausiert</option>
          <option value="archived">Archiviert</option>
        </select>

        <button
          type="button"
          onClick={checkNow}
          disabled={checking}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-ink)] px-3 py-1.5 text-xs font-medium text-[var(--accent-ink-fg)] disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", checking && "animate-spin")} />
          <span>{checking ? "Prüfe …" : "Jetzt prüfen"}</span>
        </button>

        {!isDefault && (
          <button
            type="button"
            onClick={deleteTopic}
            disabled={deleting}
            aria-label="Monitoring-Thema löschen"
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-alert)] disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Löschen</span>
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-[var(--status-alert)]">
          {error}
        </p>
      )}
    </div>
  );
}
