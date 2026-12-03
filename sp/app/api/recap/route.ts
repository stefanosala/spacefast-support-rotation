import type { RouteCtx } from "spacepress";
import type { RouteRequest, RouteResponse } from "spacepress/app";
import { home_url } from "spacepress/server/wp";
import { INTERCOM_ROLE, RECAP_FIRST_HOUR, RECAP_LAST_HOUR, SLACK_CHANNEL, SLACK_TOOL_ADDRESS } from "../../../config";
import { memberKeyForUser } from "../../../lib/identity";
import { queueCount, recapText, type RecapCover } from "../../../lib/recap";
import { isoOf, today } from "../../../lib/rotation";

// The platform cron calls this every hour (sf.jsonc). It posts once a day, in
// the first call from RECAP_FIRST_HOUR (UTC) on; a failed post is retried by
// the next hourly call until RECAP_LAST_HOUR, so a late or failed run still
// sends the morning's recap. The cron signs in as nobody, so the route is open
// to anyone; repeated calls only ever post once a day.
export const access = "anyone";

export async function GET(req: RouteRequest, { db, connectors, user }: RouteCtx): Promise<RouteResponse> {
  if (SLACK_TOOL_ADDRESS === "" || SLACK_CHANNEL === "") {
    return { status: 200, body: "The Slack recap is off. Set it up in sp/config.ts." };
  }
  // ?force=1 posts now, outside the hours and again if today's went out.
  // Only a signed-in person on the rotation may force a post.
  const force = req.query.get("force") === "1" && memberKeyForUser(user ? user.id : 0) !== "";
  const hour = Math.floor(Date.now() / 3600000) % 24;
  if (!force && (hour < RECAP_FIRST_HOUR || hour > RECAP_LAST_HOUR)) {
    return { status: 200, body: "Not recap time." };
  }
  const t = today();
  const day = isoOf(t);
  const sent = await db.system.recaps.get({ day });
  if (sent && !force) return { status: 200, body: "Already sent today." };

  const rows = await db.system.covers.list({ orderBy: { day: "asc" }, limit: 1000 });
  const covers: RecapCover[] = [];
  for (const r of rows) {
    covers.push({ day: r.day, requester: r.requester, coveredBy: r.coveredBy ?? null, note: r.note ?? null, status: r.status });
  }

  // The role pins the query (open, unassigned, one per page): only the count matters.
  let queue: number | null = null;
  if (INTERCOM_ROLE !== "") {
    const answer = await connectors.call(INTERCOM_ROLE, "search_conversations", {});
    queue = queueCount(answer);
  }

  const text = recapText(t, covers, queue, home_url("/"));
  const posted = await postToSlack(text);
  if (posted !== "") {
    return { status: 502, body: "Slack post failed (" + posted + "); the next hourly run retries." };
  }
  if (!sent) await db.system.recaps.create({ day, queue: queue === null ? -1 : queue });
  return { status: 200, body: "Recap sent." };
}

// A team connector refuses writes from a request with no signed-in member,
// and the cron has none. So the post runs as a connector run, authorized by a
// Spacefast API key limited to running connectors (SF_RECAP_KEY, a secret
// Space variable), through the Slack connection named in SLACK_TOOL_ADDRESS.

/** Posts the recap; answers "" on success, or a short reason. */
async function postToSlack(text: string): Promise<string> {
  const key = process.env.SF_RECAP_KEY ?? "";
  if (key === "") return "SF_RECAP_KEY is not set";
  const res = await fetch("https://api.spacefast.com/v1/connectors/runs", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + key },
    body: JSON.stringify({
      input: {
        kind: "tool",
        address: SLACK_TOOL_ADDRESS,
        args: { body: { channel: SLACK_CHANNEL, text, unfurl_links: false, unfurl_media: false } },
      },
      waitMs: 20000,
    }),
  });
  const raw = (await res.text()).split("\\\"").join("\"");
  if (res.status >= 300) return "connector run HTTP " + String(res.status);
  // The run must have finished, and Slack answers 200 with "ok": false on
  // errors such as not_in_channel.
  if (raw.indexOf("\"status\":\"succeeded\"") < 0) return "connector run did not succeed";
  if (raw.indexOf("\"ok\":true") < 0) return "Slack refused the message";
  return "";
}
