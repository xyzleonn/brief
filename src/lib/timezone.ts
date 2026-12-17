export const BERLIN_TZ = "Europe/Berlin";

export interface BerlinParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateKey: string;
}

const berlinPartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BERLIN_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function getBerlinParts(date: Date = new Date()): BerlinParts {
  const parts = berlinPartsFormatter.formatToParts(date);
  const map = new Map<string, string>();
  for (const p of parts) {
    if (p.type !== "literal") {
      map.set(p.type, p.value);
    }
  }
  const year = Number(map.get("year"));
  const month = Number(map.get("month"));
  const day = Number(map.get("day"));
  const rawHour = Number(map.get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.get("minute"));
  const second = Number(map.get("second"));

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${year}-${mm}-${dd}`,
  };
}

export function getBerlinDateKey(date: Date = new Date()): string {
  return getBerlinParts(date).dateKey;
}

export function formatGermanFullDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: BERLIN_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

export function formatGermanShortDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: BERLIN_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatGermanTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: BERLIN_TZ,
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatGermanDateFromKey(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export function getBerlinMidnightUtc(now: Date = new Date()): Date {
  const parts = getBerlinParts(now);
  return berlinWallClockToUtc(parts.year, parts.month, parts.day, 0, 0);
}

/**
 * Resolves a wall-clock time in Europe/Berlin (handling CET/CEST DST transitions)
 * into an exact UTC Date instance using a two-pass offset refinement.
 */
export function berlinWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = new Date(targetAsUtc);

  for (let pass = 0; pass < 2; pass += 1) {
    const actual = getBerlinParts(candidate);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      0,
      0,
    );
    const diffMs = targetAsUtc - actualAsUtc;
    if (diffMs === 0) break;
    candidate = new Date(candidate.getTime() + diffMs);
  }

  return candidate;
}

export function getNextBriefingSchedule(
  now: Date = new Date(),
  morningTime = "08:00",
  eveningTime = "20:00",
): {
  edition: "morning" | "evening";
  label: string;
  scheduledAt: Date;
  countdownText: string;
} {
  const [mH, mM] = morningTime.split(":").map(Number);
  const [eH, eM] = eveningTime.split(":").map(Number);
  const parts = getBerlinParts(now);

  const todayMorning = berlinWallClockToUtc(
    parts.year,
    parts.month,
    parts.day,
    Number.isFinite(mH) ? mH : 8,
    Number.isFinite(mM) ? mM : 0,
  );
  const todayEvening = berlinWallClockToUtc(
    parts.year,
    parts.month,
    parts.day,
    Number.isFinite(eH) ? eH : 20,
    Number.isFinite(eM) ? eM : 0,
  );

  let edition: "morning" | "evening";
  let scheduledAt: Date;

  if (now.getTime() < todayMorning.getTime()) {
    edition = "morning";
    scheduledAt = todayMorning;
  } else if (now.getTime() < todayEvening.getTime()) {
    edition = "evening";
    scheduledAt = todayEvening;
  } else {
    const nextCalendarDay = new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day + 1),
    );
    edition = "morning";
    scheduledAt = berlinWallClockToUtc(
      nextCalendarDay.getUTCFullYear(),
      nextCalendarDay.getUTCMonth() + 1,
      nextCalendarDay.getUTCDate(),
      Number.isFinite(mH) ? mH : 8,
      Number.isFinite(mM) ? mM : 0,
    );
  }

  const diffMins = Math.max(
    1,
    Math.round((scheduledAt.getTime() - now.getTime()) / 60000),
  );
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  const countdownText =
    hours > 0 ? `in ${hours} Std. ${mins} Min.` : `in ${mins} Min.`;

  return {
    edition,
    label:
      edition === "morning"
        ? `Morgen-Briefing (${morningTime})`
        : `Abend-Briefing (${eveningTime})`,
    scheduledAt,
    countdownText,
  };
}
