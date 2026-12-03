import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ROSTER, START, WEEKEND_OWNER_WEEKDAY } from "../sp/config";
import {
  isoOf,
  isWeekend,
  memberInitial,
  memberTone,
  parseIso,
  relativeShift,
  scheduledMember,
  shiftEnd,
  shiftLabel,
  shiftStart,
  shiftsInRange,
  weekday,
} from "../sp/lib/rotation";

const start = parseIso(START);
const n = ROSTER.length;

function keyOn(z: number): string {
  const m = scheduledMember(z);
  assert.ok(m, "someone is scheduled on " + isoOf(z));
  return m.key;
}

describe("dates", () => {
  it("round-trips ISO dates and rejects impossible ones", () => {
    for (const iso of ["2026-01-05", "2028-02-29", "2099-12-31"]) assert.equal(isoOf(parseIso(iso)), iso);
    assert.equal(parseIso("2027-02-29"), -1);
    assert.equal(parseIso("2026-13-01"), -1);
    assert.equal(parseIso("not a date"), -1);
  });

  it("starts the rotation on a Monday", () => {
    assert.equal(weekday(start), 0);
  });
});

describe("schedule", () => {
  it("has nobody before the start and the first person on the first day", () => {
    assert.equal(scheduledMember(start - 1), null);
    assert.equal(keyOn(start), ROSTER[0].key);
  });

  it("walks the roster on weekdays and carries over to the next week", () => {
    const weekdays: string[] = [];
    for (let z = start; weekdays.length < n + 3; z++) if (!isWeekend(z)) weekdays.push(keyOn(z));
    for (let i = 0; i < weekdays.length; i++) assert.equal(weekdays[i], ROSTER[i % n].key);
  });

  it("gives the weekend to that week's owner weekday person", () => {
    for (let week = 0; week < 3 * n; week++) {
      const monday = start + week * 7;
      const owner = keyOn(monday + WEEKEND_OWNER_WEEKDAY);
      assert.equal(keyOn(monday + 5), owner);
      assert.equal(keyOn(monday + 6), owner);
    }
  });

  it("shares weekdays and weekends equally over as many weeks as there are people", () => {
    const weekdays: Record<string, number> = {};
    const weekends: Record<string, number> = {};
    for (const m of ROSTER) {
      weekdays[m.key] = 0;
      weekends[m.key] = 0;
    }
    for (let z = start; z < start + 7 * n; z = shiftEnd(z) + 1) {
      const key = keyOn(z);
      if (isWeekend(z)) weekends[key] += 1;
      else weekdays[key] += 1;
    }
    for (const m of ROSTER) {
      assert.equal(weekdays[m.key], 5, m.key + " weekdays");
      assert.equal(weekends[m.key], 1, m.key + " weekends");
    }
  });
});

describe("shifts", () => {
  const saturday = start + 5;
  const sunday = start + 6;

  it("treats a weekend as one shift keyed by its Saturday", () => {
    assert.equal(shiftStart(saturday), saturday);
    assert.equal(shiftStart(sunday), saturday);
    assert.equal(shiftEnd(saturday), sunday);
    assert.equal(shiftStart(start + 2), start + 2);
    assert.equal(shiftEnd(start + 2), start + 2);
  });

  it("labels weekday and weekend shifts", () => {
    assert.equal(shiftLabel(start), "Monday 5 January");
    assert.equal(shiftLabel(sunday), "Weekend 10–11 January");
    assert.equal(shiftLabel(parseIso("2026-01-31")), "Weekend 31 January – 1 February");
  });

  it("selects one person's shifts in a date range, counting a weekend once", () => {
    const owner = keyOn(saturday);
    // Wednesday to Sunday of the first week: the owner's Wednesday and the weekend.
    assert.deepEqual(shiftsInRange(owner, start + 2, sunday, start), [start + 2, saturday]);
    // Only the Sunday still selects the weekend, by its Saturday.
    assert.deepEqual(shiftsInRange(owner, sunday, sunday, start), [saturday]);
    // Someone else has nothing that weekend.
    const other = ROSTER.find((m) => m.key !== owner);
    assert.ok(other);
    assert.deepEqual(shiftsInRange(other.key, saturday, sunday, start), []);
  });

  it("leaves out shifts that ended before today but keeps a weekend still running", () => {
    const owner = keyOn(saturday);
    assert.deepEqual(shiftsInRange(owner, start, sunday, sunday), [saturday]);
    assert.deepEqual(shiftsInRange(owner, start, sunday, sunday + 1), []);
  });

  it("formats relative shift timing and member badges", () => {
    assert.equal(relativeShift(start, start), "Today");
    assert.equal(relativeShift(saturday, sunday), "Today");
    assert.equal(relativeShift(start + 1, start), "Tomorrow");
    assert.equal(relativeShift(start + 5, start), "In 5 days");
    assert.equal(relativeShift(start + 14, start), "In 2 weeks");
    assert.equal(relativeShift(start - 1, start), "");

    assert.equal(memberInitial(ROSTER[0].key), ROSTER[0].name.slice(0, 1).toUpperCase());
    assert.equal(memberInitial("missing"), "?");
    assert.notEqual(memberTone(ROSTER[0].key), "gray");
    assert.equal(memberTone("missing"), "gray");
  });
});
