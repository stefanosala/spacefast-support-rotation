// Everything you need to change to run this app for your team lives here.
//
// This file is compiled to PHP along with the rest of sp/, so keep it to
// plain values: strings, numbers, and arrays of objects.

export interface Member {
  /** A short, stable id. Cover requests store it, so don't change it once in use. */
  key: string;
  /** The name the page and the recap show. */
  name: string;
  /**
   * The person's Spacefast profile name, exactly as their Spacefast account
   * shows it (case and surrounding spaces are ignored). Sign in with Spacefast
   * copies it onto the signed-in user, and the app matches on it. See the
   * README for what that means for security.
   */
  spacefastName: string;
  /** Their Spacefast account email, checked first if a sign-in ever carries one. "" for none. */
  email: string;
  /** Slack member ID (like "U012ABCDEF") so the recap can mention them. "" to use their name. */
  slackId: string;
}

/** Shown in the header, the footer, and the page title. */
export const TEAM_NAME = "Example Team";

/**
 * Who is on the rotation, in order. Weekdays walk this list and carry over
 * from one week to the next. These people are made up: replace them.
 */
export const ROSTER: Member[] = [
  { key: "ada", name: "Ada", spacefastName: "Ada Example", email: "", slackId: "" },
  { key: "bo", name: "Bo", spacefastName: "Bo Example", email: "", slackId: "" },
  { key: "cleo", name: "Cleo", spacefastName: "Cleo Example", email: "", slackId: "" },
  { key: "dev", name: "Dev", spacefastName: "Dev Example", email: "", slackId: "" },
  { key: "emeka", name: "Emeka", spacefastName: "Emeka Example", email: "", slackId: "" },
  { key: "fern", name: "Fern", spacefastName: "Fern Example", email: "", slackId: "" },
];

/** The Monday the rotation starts, as YYYY-MM-DD. The first person in ROSTER takes it. */
export const START = "2026-01-05";

/**
 * Which weekday's person also takes that week's weekend: 0 is Monday, 4 is
 * Friday. With the default, Wednesday's person has days off on either side.
 * If the roster has 5 or 10 people, everyone lands on the same weekday every
 * week, so one person would get every weekend: see the README.
 */
export const WEEKEND_OWNER_WEEKDAY = 2;

/** What the person on duty does, shown under today's name. */
export const WEEKDAY_DUTY = "Own the queue and reply to every customer within 4 business hours.";
export const WEEKEND_DUTY = "Check the queue once a day, reply to every customer, and fix only what's urgent.";

// The daily Slack recap. Leave SLACK_TOOL_ADDRESS or SLACK_CHANNEL empty to
// turn it off; the rest of the app works without it.

/**
 * The connector tool that posts a Slack message, as `<connectionId>/<tool>`.
 * With Slack's Web API (OpenAPI) connector the tool is `chat.chatPostMessage`.
 * `sf connectors connections list` shows the connection ID, and
 * `sf connectors inspect <connector> --query chat` the tool names.
 */
export const SLACK_TOOL_ADDRESS = "";

/** The channel the recap goes to, by name or ID. Invite the bot to it. */
export const SLACK_CHANNEL = "";

/** The recap posts once a day, in the first hourly run from this hour on (UTC). */
export const RECAP_FIRST_HOUR = 7;

/** If posting keeps failing, hourly runs retry up to and including this hour (UTC). */
export const RECAP_LAST_HOUR = 9;

/**
 * The connector role in sf.jsonc that reads the Intercom queue, or "" to
 * leave the queue line out of the recap.
 */
export const INTERCOM_ROLE = "";
