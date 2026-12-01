import { describe, expect, test } from "vitest";
import {
  addDays, buildEntryMap, computeBadges, computeStreak, computeStreakBatch, daysInMonth, eachDay,
  fmt, gradeOf, isScheduled, monthRange, parseDate, statForRange, targetInRange, weekKey, weekdayOf,
  type Entry, type Habit,
} from "../core";

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: "h1", name: "Read", category: "Learning", goal: 31, frequency_type: "daily",
    weekdays: "", times_per_week: 0, quantity_target: 0, quantity_unit: "",
    verify_type: "manual", verify_config: "", goal_id: null, milestone_id: null,
    interval_days: 0, position: 0, archived: 0, why: "", pause_until: null,
    ...over,
  };
}

function entry(date: string, status: Entry["status"] = "done", habit_id = "h1"): Entry {
  return { habit_id, date, status, quantity: null, note: null, source: "manual", duration_minutes: null, created_at: date };
}

/** Builds entries for consecutive days starting at `from`, one status char per day: d=done s=skipped .=missed */
function days(from: string, pattern: string, habit_id = "h1"): Entry[] {
  const out: Entry[] = [];
  [...pattern].forEach((c, i) => {
    const date = fmt(addDays(parseDate(from), i));
    if (c === "d") out.push(entry(date, "done", habit_id));
    if (c === "s") out.push(entry(date, "skipped", habit_id));
  });
  return out;
}

describe("dates", () => {
  test("fmt and parseDate round-trip", () => {
    expect(fmt(parseDate("2026-02-28"))).toBe("2026-02-28");
    expect(fmt(addDays(parseDate("2026-02-28"), 1))).toBe("2026-03-01");
    expect(fmt(addDays(parseDate("2024-02-28"), 1))).toBe("2024-02-29");
  });

  test("daysInMonth handles leap years", () => {
    expect(daysInMonth(2024, 1)).toBe(29);
    expect(daysInMonth(2026, 1)).toBe(28);
    expect(daysInMonth(1900, 1)).toBe(28);
    expect(daysInMonth(2000, 1)).toBe(29);
    expect(daysInMonth(2026, 11)).toBe(31);
  });

  test("weekdayOf matches Date#getDay", () => {
    for (const d of eachDay("2023-12-25", "2026-01-10")) {
      expect(weekdayOf(d)).toBe(parseDate(d).getDay());
    }
  });

  test("weekKey returns the Monday of the week, across month and year edges", () => {
    expect(weekKey("2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(weekKey("2026-12-14")).toBe("2026-12-14"); // Monday
    expect(weekKey("2026-03-01")).toBe("2026-02-23");
    expect(weekKey("2027-01-02")).toBe("2026-12-28");
  });

  test("eachDay is inclusive and crosses month ends", () => {
    expect([...eachDay("2026-01-30", "2026-02-02")]).toEqual(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"]);
    expect([...eachDay("2026-01-02", "2026-01-01")]).toEqual([]);
  });

  test("monthRange covers the whole month", () => {
    expect(monthRange(2024, 1)).toEqual({ from: "2024-02-01", to: "2024-02-29" });
  });
});

describe("isScheduled", () => {
  test("daily and weekly habits are scheduled every day", () => {
    expect(isScheduled(habit(), "2026-12-20")).toBe(true);
    expect(isScheduled(habit({ frequency_type: "weekly", times_per_week: 3 }), "2026-12-20")).toBe(true);
  });

  test("weekday habits only on their days", () => {
    const h = habit({ frequency_type: "weekdays", weekdays: "1, 3,5" }); // Mon, Wed, Fri
    expect(isScheduled(h, "2026-12-14")).toBe(true); // Mon
    expect(isScheduled(h, "2026-12-15")).toBe(false); // Tue
    expect(isScheduled(h, "2026-12-18")).toBe(true); // Fri
    expect(isScheduled(habit({ frequency_type: "weekdays", weekdays: "" }), "2026-12-14")).toBe(false);
  });

  test("interval habits repeat every N days from a fixed epoch", () => {
    const h = habit({ frequency_type: "interval", interval_days: 14 });
    const hits = [...eachDay("2026-01-01", "2026-03-31")].filter((d) => isScheduled(h, d));
    expect(hits.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < hits.length; i++) {
      expect((parseDate(hits[i]).getTime() - parseDate(hits[i - 1]).getTime()) / 86400000).toBe(14);
    }
  });

  test("paused habits are not scheduled up to and including pause_until", () => {
    const h = habit({ pause_until: "2026-12-10" });
    expect(isScheduled(h, "2026-12-10")).toBe(false);
    expect(isScheduled(h, "2026-12-11")).toBe(true);
  });
});

describe("targets and stats", () => {
  test("targetInRange per frequency", () => {
    expect(targetInRange(habit({ goal: 20 }), "2026-12-01", "2026-12-31")).toBe(20);
    expect(targetInRange(habit({ goal: 40 }), "2026-12-01", "2026-12-31")).toBe(31);
    expect(targetInRange(habit({ frequency_type: "weekdays", weekdays: "0,6" }), "2026-12-01", "2026-12-31")).toBe(8);
    expect(targetInRange(habit({ frequency_type: "weekly", times_per_week: 3 }), "2026-12-01", "2026-12-28")).toBe(12);
  });

  test("statForRange counts done and skipped, and skips shrink the target", () => {
    const h = habit({ goal: 10 });
    const emap = buildEntryMap(days("2026-12-01", "ddddds...."));
    const s = statForRange(h, emap, "2026-12-01", "2026-12-10");
    expect(s).toMatchObject({ done: 5, skipped: 1, scheduled: 10, target: 10 });
    expect(s.pct).toBe(Math.round((5 / 9) * 100));
  });

  test("statForRange caps pct at 100 and never divides by zero", () => {
    const h = habit({ goal: 0 });
    const s = statForRange(h, buildEntryMap(days("2026-12-01", "ddd")), "2026-12-01", "2026-12-03");
    expect(s.target).toBe(1);
    expect(s.pct).toBe(100);
  });

  test("gradeOf boundaries", () => {
    expect([95, 90, 85, 75, 65, 50, 44].map(gradeOf)).toEqual(["A+", "A+", "A", "B", "C", "D", "F"]);
  });
});

describe("computeStreak (daily)", () => {
  const today = "2026-12-20";

  test("counts consecutive done days up to today", () => {
    const emap = buildEntryMap(days("2026-12-16", "ddddd"));
    expect(computeStreak(habit(), emap, today)).toMatchObject({ current: 5, longest: 5, unit: "days" });
  });

  test("today still pending does not break the streak", () => {
    const emap = buildEntryMap(days("2026-12-16", "dddd"));
    expect(computeStreak(habit(), emap, today).current).toBe(4);
  });

  test("a missed day with no freeze resets the streak but keeps the longest", () => {
    const emap = buildEntryMap(days("2026-12-14", "ddd.ddd"));
    expect(computeStreak(habit(), emap, today)).toMatchObject({ current: 3, longest: 3, freezes: 0 });
  });

  test("skipped days pause the streak instead of breaking it", () => {
    const emap = buildEntryMap(days("2026-12-14", "dddssdd"));
    expect(computeStreak(habit(), emap, today).current).toBe(5);
  });

  test("seven days in a row earns a freeze that absorbs the next miss", () => {
    const emap = buildEntryMap(days("2026-12-08", "ddddddd.dddd"));
    const s = computeStreak(habit(), emap, "2026-12-19");
    expect(s.current).toBe(11);
    expect(s.freezes).toBe(0);
  });

  test("freezes are capped at three", () => {
    const emap = buildEntryMap(days("2026-11-01", "d".repeat(35)));
    expect(computeStreak(habit(), emap, "2026-12-05").freezes).toBe(3);
  });

  test("weekday habits ignore unscheduled days", () => {
    const h = habit({ frequency_type: "weekdays", weekdays: "1,3,5" });
    const emap = buildEntryMap([entry("2026-12-07"), entry("2026-12-09"), entry("2026-12-11"), entry("2026-12-14")]);
    expect(computeStreak(h, emap, "2026-12-15").current).toBe(4);
  });

  test("batch result matches single computation", () => {
    const habits = [habit(), habit({ id: "h2" })];
    const emap = buildEntryMap([...days("2026-12-10", "dd.ddd"), ...days("2026-12-12", "ddddd", "h2")]);
    const batch = computeStreakBatch(habits, emap, "2026-12-16");
    for (const h of habits) expect(batch.get(h.id)).toEqual(computeStreak(h, emap, "2026-12-16"));
  });
});

describe("computeStreak (weekly)", () => {
  const h = habit({ frequency_type: "weekly", times_per_week: 2 });

  test("counts weeks that met the target; the current week is neutral until met", () => {
    const emap = buildEntryMap([
      entry("2026-11-30"), entry("2026-12-02"), // week of Nov 30: met
      entry("2026-12-07"), entry("2026-12-08"), // week of Dec 7: met
      entry("2026-12-14"), // week of Dec 14 (current): 1 of 2
    ]);
    expect(computeStreak(h, emap, "2026-12-16")).toMatchObject({ current: 2, longest: 2, unit: "weeks" });
  });

  test("a missed past week resets the run", () => {
    const emap = buildEntryMap([entry("2026-11-30"), entry("2026-12-02"), entry("2026-12-14"), entry("2026-12-15")]);
    expect(computeStreak(h, emap, "2026-12-16")).toMatchObject({ current: 1, longest: 1 });
  });
});

describe("computeBadges", () => {
  test("perfect day needs every scheduled habit done", () => {
    const habits = [habit(), habit({ id: "h2" })];
    const all = [entry("2026-12-01"), entry("2026-12-01", "done", "h2"), entry("2026-12-02")];
    const emap = buildEntryMap(all);
    const badges = computeBadges(habits, emap, computeStreakBatch(habits, emap, "2026-12-02"), all);
    const byId = Object.fromEntries(badges.map((b) => [b.id, b.earned]));
    expect(byId.perfect1).toBe(true);
    expect(byId.perfect7).toBe(false);
    expect(byId.streak7).toBe(false);
  });
});
