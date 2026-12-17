import { describe, expect, it } from "vitest";
import {
  berlinWallClockToUtc,
  getBerlinParts,
  getNextBriefingSchedule,
} from "../src/lib/timezone";

describe("Europe/Berlin timezone & DST handling", () => {
  it("converts winter CET wall-clock (08:00) to 07:00 UTC", () => {
    const utc = berlinWallClockToUtc(2026, 1, 15, 8, 0);
    expect(utc.toISOString()).toBe("2026-01-15T07:00:00.000Z");
    expect(getBerlinParts(utc).hour).toBe(8);
  });

  it("converts summer CEST wall-clock (08:00) to 06:00 UTC", () => {
    const utc = berlinWallClockToUtc(2026, 7, 15, 8, 0);
    expect(utc.toISOString()).toBe("2026-07-15T06:00:00.000Z");
    expect(getBerlinParts(utc).hour).toBe(8);
  });

  it("selects evening briefing when current Berlin time is 14:30", () => {
    const now = berlinWallClockToUtc(2026, 12, 17, 14, 30);
    const next = getNextBriefingSchedule(now, "08:00", "20:00");
    expect(next.edition).toBe("evening");
    expect(getBerlinParts(next.scheduledAt).hour).toBe(20);
  });

  it("rolls over to next day morning briefing after 20:00", () => {
    const now = berlinWallClockToUtc(2026, 12, 17, 21, 0);
    const next = getNextBriefingSchedule(now, "08:00", "20:00");
    expect(next.edition).toBe("morning");
    expect(getBerlinParts(next.scheduledAt).day).toBe(18);
  });
});
