"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type ThemeMode = "light" | "dark" | "system";

function applyColorScheme(mode: ThemeMode) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const value = mode === "system" ? "light dark" : mode;
  if (meta) {
    meta.setAttribute("content", value);
  }
  try {
    if (mode === "system") {
      localStorage.removeItem("color-scheme");
    } else {
      localStorage.setItem("color-scheme", mode);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

const listeners = new Set<() => void>();

function readStoredMode(): ThemeMode {
  try {
    const stored = localStorage.getItem("color-scheme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return "system";
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === "color-scheme") {
      applyColorScheme(readStoredMode());
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function ThemeToggle({
  compact = false,
  isGuest = true,
}: {
  compact?: boolean;
  isGuest?: boolean;
}) {
  const mode = useSyncExternalStore<ThemeMode>(
    subscribe,
    readStoredMode,
    () => "system",
  );

  const selectMode = (next: ThemeMode) => {
    applyColorScheme(next);
    listeners.forEach((l) => l());
    if (!isGuest) {
      fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      }).catch(() => null);
    }
  };

  if (compact) {
    const cycle = () => {
      const order: ThemeMode[] = ["system", "light", "dark"];
      const next = order[(order.indexOf(mode) + 1) % order.length];
      selectMode(next);
    };
    return (
      <button
        type="button"
        onClick={cycle}
        aria-label={`Darstellung wechseln (aktuell: ${mode})`}
        title={`Darstellung: ${mode === "system" ? "System" : mode === "light" ? "Hell" : "Dunkel"}`}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        {mode === "light" ? (
          <Sun className="h-3.5 w-3.5" />
        ) : mode === "dark" ? (
          <Moon className="h-3.5 w-3.5" />
        ) : (
          <Monitor className="h-3.5 w-3.5" />
        )}
        <span>
          {mode === "system" ? "System" : mode === "light" ? "Hell" : "Dunkel"}
        </span>
      </button>
    );
  }

  const options: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: "system", label: "System", icon: Monitor },
    { id: "light", label: "Hell", icon: Sun },
    { id: "dark", label: "Dunkel", icon: Moon },
  ];

  return (
    <div
      role="group"
      aria-label="Erscheinungsbild"
      className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => selectMode(opt.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
