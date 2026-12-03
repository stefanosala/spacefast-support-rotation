import { f, table } from "spacepress";

// A request for cover on one shift, keyed by the shift's first day. "open"
// waits for a teammate, "covered" names who took it, and "cancelled" is
// withdrawn by the requester. Writes go through the actions only.
export const covers = table(
  {
    day: f.text().max(10),
    requester: f.text().max(32),
    coveredBy: f.text().max(32).optional(),
    note: f.text().max(280).optional(),
    status: f.select(["open", "covered", "cancelled"]).default("open"),
  },
  { access: { read: "anyone", create: "admin", update: "admin", delete: "admin" } },
);

// One row per day the recap went out, so the hourly cron posts it once.
// `queue` is the Intercom count that morning, or -1 when it was not read.
// Only the recap route writes it, through db.system.
export const recaps = table(
  {
    day: f.text().max(10).unique(),
    queue: f.integer(),
  },
  { access: { read: "admin", create: "admin", update: "admin", delete: "admin" } },
);
