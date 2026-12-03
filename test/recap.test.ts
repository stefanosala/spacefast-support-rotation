import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ROSTER, START, TEAM_NAME } from "../sp/config";
import { queueCount, recapText, type RecapCover } from "../sp/lib/recap";
import { isoOf, parseIso } from "../sp/lib/rotation";

const monday = parseIso(START);
const url = "https://rotation.example/";
const [first, second, third] = ROSTER;

function withSlackIds<T>(fn: () => T): T {
  const saved = ROSTER.map((m) => m.slackId);
  ROSTER.forEach((m, i) => {
    m.slackId = "UTEST" + String(i);
  });
  try {
    return fn();
  } finally {
    ROSTER.forEach((m, i) => {
      m.slackId = saved[i];
    });
  }
}

describe("recapText", () => {
  it("names today and tomorrow, and leaves the queue out without Intercom", () => {
    const text = recapText(monday, [], null, url);
    assert.deepEqual(text.split("\n"), [
      "*" + TEAM_NAME + " support · Monday 5 January*",
      "• Today: " + first.name,
      "• Tomorrow: " + second.name,
      "• Needs cover: nobody",
      "<" + url + "|Open the rotation>",
    ]);
  });

  it("adds the Intercom count, or says it couldn't read it", () => {
    assert.match(recapText(monday, [], 3, url), /^• Intercom: \*3\* open, unassigned conversations$/m);
    assert.match(recapText(monday, [], 1, url), /^• Intercom: \*1\* open, unassigned conversation$/m);
    assert.match(recapText(monday, [], -1, url), /^• Intercom: couldn't read the queue this morning$/m);
  });

  it("mentions people by Slack ID when they have one", () => {
    const text = withSlackIds(() => recapText(monday, [], null, url));
    assert.match(text, /^• Today: <@UTEST0>$/m);
    assert.match(text, /^• Tomorrow: <@UTEST1>$/m);
  });

  it("shows who is covering and which shifts still need cover", () => {
    const covers: RecapCover[] = [
      { day: isoOf(monday), requester: first.key, coveredBy: third.key, note: null, status: "covered" },
      { day: isoOf(monday + 1), requester: second.key, coveredBy: null, note: "Dentist", status: "open" },
      { day: isoOf(monday - 7), requester: first.key, coveredBy: null, note: null, status: "open" },
      { day: isoOf(monday + 2), requester: third.key, coveredBy: null, note: null, status: "cancelled" },
    ];
    const lines = recapText(monday, covers, null, url).split("\n");
    assert.equal(lines[1], "• Today: " + third.name + " (covering for " + first.name + ")");
    assert.equal(lines[2], "• Tomorrow: " + second.name + " (asked for cover, still open)");
    // Past and cancelled requests are left out.
    assert.deepEqual(lines.slice(3, 5), ["• Needs cover:", "    ◦ Tuesday 6 January: " + second.name + " (Dentist)"]);
  });
});

describe("queueCount", () => {
  it("reads the search's own total_count, not a conversation's", () => {
    const answer = JSON.stringify({
      conversations: [{ id: "1", tags: { total_count: 9 } }],
      total_count: 4,
      pages: { page: 1, total_count: 99 },
    });
    assert.equal(queueCount(answer), 4);
  });

  it("reads a count wrapped in MCP content blocks", () => {
    const inner = JSON.stringify({ total_count: 12, pages: { page: 1 } });
    assert.equal(queueCount({ content: [{ type: "text", text: inner }] }), 12);
  });

  it("answers -1 when there is no count", () => {
    assert.equal(queueCount("nothing here"), -1);
    assert.equal(queueCount({ error: "unbound" }), -1);
  });
});
