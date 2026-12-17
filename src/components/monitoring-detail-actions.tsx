"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function MonitoringDetailActions({
  topicId,
  initialStatus,
}: {
  topicId: number;
  initialStatus: "active" | "paused" | "archived";
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [checking, setChecking] = useState(false);

  async function updateStatus(next: "active" | "paused" | "archived") {
    setStatus(next);
    await fetch(`/api/monitoring/${topicId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    router.refresh();
  }

  async function checkNow() {
    setChecking(true);
    try {
      await fetch(`/api/monitoring/${topicId}/check`, { method: "POST" });
      router.refresh();
    } finally {
      setChecking(false);
    }
  }

  return (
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
    </div>
  );
}
