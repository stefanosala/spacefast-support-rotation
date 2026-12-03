import { mutation, type MutationCtx } from "spacepress";
import { HttpError } from "spacepress/server";
import { memberKeyForUser } from "./lib/identity";
import { isoOf, parseIso, scheduledMember, shiftEnd, shiftsInRange, shiftStart, today } from "./lib/rotation";

/** The roster key of the signed-in Spacefast account, or an error. */
function callerMember(user: MutationCtx["user"]): string {
  if (!user) throw new HttpError(401, "sign_in_required", "Sign in with Spacefast first.");
  const key = memberKeyForUser(user.id);
  if (key === "") throw new HttpError(403, "not_on_rotation", "Your Spacefast account isn't on the rotation.");
  return key;
}

export const requestCover = mutation(
  { access: "authenticated", rateLimit: "20/min" },
  async ({ db, user }, { day, note }: { day: string; note?: string }) => {
    const me = callerMember(user);
    const parsed = parseIso(day);
    if (parsed < 0) throw new HttpError(422, "invalid_input", "That isn't a valid date.", "/day");
    // A weekend is one shift: a request for either day covers both, keyed by the Saturday.
    const z = shiftStart(parsed);
    if (shiftEnd(z) < today()) throw new HttpError(422, "invalid_input", "That shift has already passed.", "/day");
    const scheduled = scheduledMember(z);
    if (!scheduled || scheduled.key !== me) {
      throw new HttpError(422, "not_your_shift", "You can only request cover for your own shifts.", "/day");
    }
    const shift = isoOf(z);
    const open = await db.system.covers.get({ day: shift, status: "open" });
    const covered = await db.system.covers.get({ day: shift, status: "covered" });
    if (open || covered) throw new HttpError(409, "already_requested", "There's already a cover request for that shift.", "/day");
    const text = (note ?? "").trim();
    const row = await db.system.covers.create({
      day: shift,
      requester: me,
      note: text === "" ? null : text.slice(0, 280),
      status: "open",
    });
    return { id: row.id };
  },
);

/** The longest stretch one request may cover, in days. */
const MAX_RANGE_DAYS = 92;

/**
 * Asks for cover on every one of the caller's shifts from `from` to `to`
 * inclusive, such as a holiday. A weekend counts once. Shifts that already
 * have an open or taken request are left alone.
 */
export const requestCoverRange = mutation(
  { access: "authenticated", rateLimit: "10/min" },
  async ({ db, user }, { from, to, note }: { from: string; to: string; note?: string }) => {
    const me = callerMember(user);
    const start = parseIso(from);
    const end = parseIso(to);
    if (start < 0) throw new HttpError(422, "invalid_input", "Pick the first day you're away.", "/from");
    if (end < 0) throw new HttpError(422, "invalid_input", "Pick the last day you're away.", "/to");
    if (end < start) throw new HttpError(422, "invalid_input", "The last day can't be before the first.", "/to");
    if (end - start >= MAX_RANGE_DAYS) {
      throw new HttpError(422, "invalid_input", "Request up to three months at a time.", "/to");
    }
    const text = (note ?? "").trim();
    let created = 0;
    let skipped = 0;
    for (const z of shiftsInRange(me, start, end, today())) {
      const shift = isoOf(z);
      const open = await db.system.covers.get({ day: shift, status: "open" });
      const covered = await db.system.covers.get({ day: shift, status: "covered" });
      if (open || covered) {
        skipped += 1;
        continue;
      }
      await db.system.covers.create({
        day: shift,
        requester: me,
        note: text === "" ? null : text.slice(0, 280),
        status: "open",
      });
      created += 1;
    }
    if (created === 0) {
      throw new HttpError(
        422,
        "no_shifts",
        skipped > 0 ? "You've already requested cover for every shift in those dates." : "You don't have any shifts in those dates.",
        "/from",
      );
    }
    return { created, skipped };
  },
);

export const cancelCover = mutation(
  { access: "authenticated", rateLimit: "20/min" },
  async ({ db, user }, { id }: { id: number }) => {
    const me = callerMember(user);
    const row = await db.system.covers.get(id);
    if (!row) throw new HttpError(404, "not_found", "That request is gone.");
    if (row.requester !== me) throw new HttpError(403, "forbidden", "Only the person who asked can withdraw it.");
    if (row.status !== "open") throw new HttpError(409, "not_open", "Someone already took it. Ask them to hand it back.");
    await db.system.covers.update(id, { status: "cancelled" });
    return { id };
  },
);

export const takeCover = mutation(
  { access: "authenticated", rateLimit: "20/min" },
  async ({ db, user }, { id }: { id: number }) => {
    const me = callerMember(user);
    const row = await db.system.covers.get(id);
    if (!row) throw new HttpError(404, "not_found", "That request is gone.");
    if (row.status !== "open") throw new HttpError(409, "not_open", "Someone beat you to it.");
    if (row.requester === me) throw new HttpError(422, "own_request", "You can't cover your own shift.");
    if (shiftEnd(parseIso(row.day)) < today()) throw new HttpError(422, "in_the_past", "That shift has already passed.");
    await db.system.covers.update(id, { status: "covered", coveredBy: me });
    return { id };
  },
);

export const releaseCover = mutation(
  { access: "authenticated", rateLimit: "20/min" },
  async ({ db, user }, { id }: { id: number }) => {
    const me = callerMember(user);
    const row = await db.system.covers.get(id);
    if (!row) throw new HttpError(404, "not_found", "That request is gone.");
    if (row.status !== "covered" || row.coveredBy !== me) {
      throw new HttpError(403, "forbidden", "Only the person covering can hand it back.");
    }
    await db.system.covers.update(id, { status: "open", coveredBy: null });
    return { id };
  },
);
