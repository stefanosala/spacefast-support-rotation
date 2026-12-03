import { TEAM_NAME } from "../config";
import { isoOf, longDate, memberByKey, parseIso, scheduledMember, shiftEnd, shiftLabel, shiftStart } from "./rotation";

/** A cover request as the recap reads it. */
export interface RecapCover {
  day: string;
  requester: string;
  coveredBy: string | null;
  note: string | null;
  status: string;
}

/** A Slack mention of a roster member, which notifies them, or their name without a Slack ID. */
function mention(key: string | null | undefined): string {
  const m = memberByKey(key);
  if (!m) return "nobody";
  return m.slackId !== "" ? "<@" + m.slackId + ">" : m.name;
}

/** Who is on duty on day `z`, with a note when someone is covering. */
function dutyLine(z: number, covers: RecapCover[]): string {
  const scheduled = scheduledMember(z);
  if (!scheduled) return "not started yet";
  const shift = isoOf(shiftStart(z));
  for (const c of covers) {
    if (c.day !== shift) continue;
    if (c.status === "covered" && c.coveredBy) {
      return mention(c.coveredBy) + " (covering for " + scheduled.name + ")";
    }
    if (c.status === "open") return mention(scheduled.key) + " (asked for cover, still open)";
  }
  return mention(scheduled.key);
}

/**
 * The open, unassigned count from an Intercom `search_conversations` answer.
 * The tool answers text with the search JSON inside it; the search's own
 * `total_count` is the last one before its `pages` object (conversations carry
 * nested `total_count`s of their own). Returns -1 when the answer has none.
 */
export function queueCount(answer: unknown): number {
  // A wrapped answer (MCP content blocks) stringifies with escaped quotes.
  const raw = typeof answer === "string" ? answer : JSON.stringify(answer);
  const text = raw.split("\\\"").join("\"");
  const pagesAt = text.lastIndexOf("\"pages\"");
  const head = pagesAt >= 0 ? text.slice(0, pagesAt) : text;
  const key = "\"total_count\"";
  const at = head.lastIndexOf(key);
  if (at < 0) return -1;
  let i = at + key.length;
  while (i < head.length && (head.charAt(i) === ":" || head.charAt(i) === " ")) i++;
  let digits = "";
  while (i < head.length && head.charAt(i) >= "0" && head.charAt(i) <= "9") {
    digits = digits + head.charAt(i);
    i++;
  }
  return digits === "" ? -1 : parseInt(digits, 10);
}

/**
 * The Slack message for day `t`. `queue` is the Intercom count, -1 when it
 * could not be read, or null when Intercom is not set up (the line is left out).
 */
export function recapText(t: number, covers: RecapCover[], queue: number | null, pageUrl: string): string {
  const lines: string[] = [];
  lines.push("*" + TEAM_NAME + " support · " + longDate(t) + "*");
  lines.push("• Today: " + dutyLine(t, covers));
  lines.push("• Tomorrow: " + dutyLine(t + 1, covers));
  if (queue !== null) {
    lines.push(
      queue >= 0
        ? "• Intercom: *" + String(queue) + "* open, unassigned " + (queue === 1 ? "conversation" : "conversations")
        : "• Intercom: couldn't read the queue this morning",
    );
  }
  const open: RecapCover[] = [];
  for (const c of covers) {
    if (c.status === "open" && shiftEnd(parseIso(c.day)) >= t) open.push(c);
  }
  if (open.length === 0) {
    lines.push("• Needs cover: nobody");
  } else {
    lines.push("• Needs cover:");
    for (const c of open) {
      lines.push("    ◦ " + shiftLabel(parseIso(c.day)) + ": " + mention(c.requester) + (c.note ? " (" + c.note + ")" : ""));
    }
  }
  lines.push("<" + pageUrl + "|Open the rotation>");
  return lines.join("\n");
}
