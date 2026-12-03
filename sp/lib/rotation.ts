// The rotation rule, as plain integer date math so it compiles to PHP unchanged.
//
// Weekdays walk the roster in order, carrying over from one week to the next:
// five weekdays and six people means each week one person is off, and the
// cycle repeats every six weeks. The weekend goes to the person on one
// weekday of that week (WEEKEND_OWNER_WEEKDAY, Wednesday by default). Over
// as many weeks as there are people, everyone gets five weekdays and one
// weekend, as long as the roster size is not a multiple of five.

import { ROSTER, START, WEEKEND_OWNER_WEEKDAY, type Member } from "../config";

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

function pad2(n: number): string {
  return n < 10 ? "0" + String(n) : String(n);
}

/** Days since 1970-01-01 for a civil date (Howard Hinnant's days_from_civil). */
export function dayNumber(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = floorDiv(yy, 400);
  const yoe = yy - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = floorDiv(153 * mp + 2, 5) + d - 1;
  const doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The YYYY-MM-DD date of a day number. */
export function isoOf(z: number): string {
  const zz = z + 719468;
  const era = floorDiv(zz, 146097);
  const doe = zz - era * 146097;
  const yoe = floorDiv(doe - floorDiv(doe, 1460) + floorDiv(doe, 36524) - floorDiv(doe, 146096), 365);
  const doy = doe - (365 * yoe + floorDiv(yoe, 4) - floorDiv(yoe, 100));
  const mp = floorDiv(5 * doy + 2, 153);
  const d = doy - floorDiv(153 * mp + 2, 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return String(y) + "-" + pad2(m) + "-" + pad2(d);
}

/** The day number of a YYYY-MM-DD string, or -1 when it is not a real date. */
export function parseIso(iso: string): number {
  if (iso.length !== 10 || iso.charAt(4) !== "-" || iso.charAt(7) !== "-") return -1;
  const y = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  if (!(y > 1970) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return -1;
  const z = dayNumber(y, m, d);
  return isoOf(z) === iso ? z : -1;
}

/** 0 for Monday through 6 for Sunday. */
export function weekday(z: number): number {
  return ((z % 7) + 7 + 3) % 7;
}

export function isWeekend(z: number): boolean {
  return weekday(z) >= 5;
}

/** Today in UTC, as a day number. */
export function today(): number {
  return floorDiv(Date.now(), 86400000);
}

/** Index into ROSTER of the person scheduled on a day, or -1 before the rotation starts. */
export function scheduledIndex(z: number): number {
  const offset = z - parseIso(START);
  if (offset < 0) return -1;
  const week = floorDiv(offset, 7);
  const dow = offset % 7;
  const slot = dow < 5 ? week * 5 + dow : week * 5 + WEEKEND_OWNER_WEEKDAY;
  return slot % ROSTER.length;
}

/** The roster member scheduled on a day, or null before the rotation starts. */
export function scheduledMember(z: number): Member | null {
  const idx = scheduledIndex(z);
  if (idx < 0) return null;
  const m = ROSTER[idx];
  return m ? m : null;
}

/** The roster member a Spacefast account email belongs to. */
export function memberByEmail(email: string): Member | null {
  const wanted = email.trim().toLowerCase();
  if (wanted === "") return null;
  for (const m of ROSTER) {
    if (m.email !== "" && m.email.trim().toLowerCase() === wanted) return m;
  }
  return null;
}

/** The roster member whose Spacefast profile name this is, ignoring case and spacing. */
export function memberBySpacefastName(name: string): Member | null {
  const wanted = name.trim().toLowerCase();
  if (wanted === "") return null;
  for (const m of ROSTER) {
    if (m.spacefastName.trim().toLowerCase() === wanted) return m;
  }
  return null;
}

export function memberByKey(key: string | null | undefined): Member | null {
  for (const m of ROSTER) {
    if (m.key === key) return m;
  }
  return null;
}

/** "Monday 5 January" */
export function longDate(z: number): string {
  const iso = isoOf(z);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  return WEEKDAYS[weekday(z)] + " " + String(d) + " " + MONTHS[m - 1];
}

/**
 * A shift is one weekday, or a whole weekend: Saturday and Sunday are one shift
 * that starts on the Saturday. Cover requests are keyed by the shift's first day.
 */
export function shiftStart(z: number): number {
  return weekday(z) === 6 ? z - 1 : z;
}

/** The last day of the shift that starts on `start`. */
export function shiftEnd(start: number): number {
  return isWeekend(start) ? start + 1 : start;
}

/** "Wednesday 7 January", or "Weekend 10–11 January" for a weekend shift. */
export function shiftLabel(z: number): string {
  const start = shiftStart(z);
  if (!isWeekend(start)) return longDate(start);
  const a = isoOf(start);
  const b = isoOf(start + 1);
  const am = parseInt(a.slice(5, 7), 10);
  const bm = parseInt(b.slice(5, 7), 10);
  const ad = String(parseInt(a.slice(8, 10), 10));
  const bd = String(parseInt(b.slice(8, 10), 10));
  if (am === bm) return "Weekend " + ad + "–" + bd + " " + MONTHS[am - 1];
  return "Weekend " + ad + " " + MONTHS[am - 1] + " – " + bd + " " + MONTHS[bm - 1];
}

/**
 * The first days of `member`'s shifts that touch the days `from` to `to`
 * (day numbers, inclusive) and have not ended before `today`. A weekend is
 * one shift: either of its days selects it once.
 */
export function shiftsInRange(member: string, from: number, to: number, today: number): number[] {
  const shifts: number[] = [];
  let z = shiftStart(from);
  while (z <= to) {
    const scheduled = scheduledMember(z);
    if (scheduled && scheduled.key === member && shiftEnd(z) >= today) shifts.push(z);
    z = shiftEnd(z) + 1;
  }
  return shifts;
}

/** "Mon 5 Jan" */
export function shortDate(z: number): string {
  const iso = isoOf(z);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  return WEEKDAYS_SHORT[weekday(z)] + " " + String(d) + " " + MONTHS[m - 1].slice(0, 3);
}

const MEMBER_TONES = ["blue", "purple", "green", "orange", "pink", "yellow"];

/** Consistent avatar hue name for a roster member. */
export function memberTone(key: string | null | undefined): string {
  for (let i = 0; i < ROSTER.length; i++) {
    const m = ROSTER[i];
    if (m && m.key === key) return MEMBER_TONES[i % MEMBER_TONES.length] ?? "gray";
  }
  return "gray";
}

/** First letter of a roster member's name for avatar marks. */
export function memberInitial(key: string | null | undefined): string {
  const m = memberByKey(key);
  return m && m.name.length > 0 ? m.name.slice(0, 1).toUpperCase() : "?";
}

/** Short relative timing from `todayZ` to the shift containing day `z`. */
export function relativeShift(z: number, todayZ: number): string {
  const startZ = shiftStart(z);
  const endZ = shiftEnd(startZ);
  if (todayZ >= startZ && todayZ <= endZ) return "Today";
  const diff = startZ - todayZ;
  if (diff === 1) return "Tomorrow";
  if (diff > 1 && diff < 14) return "In " + String(diff) + " days";
  if (diff >= 14) {
    const weeks = floorDiv(diff + 3, 7);
    return "In " + String(weeks) + " weeks";
  }
  return "";
}
