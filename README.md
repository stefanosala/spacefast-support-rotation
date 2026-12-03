# Support rotation

A small web app that runs a team's daily support rotation: who is on the queue
today, who is next, who needs cover, and a short recap in Slack every morning.
It is built with [SpacePress](https://www.npmjs.com/package/spacepress) and runs
on [Spacefast](https://spacefast.com).

It is a complete, working app in a few hundred lines, and a compact tour of
what you can build on Spacefast without running any servers of your own.

[![Watch the 40-second presentation](docs/demo-poster.png)](https://github.com/stefanosala/spacefast-support-rotation/blob/main/docs/demo.mp4)

> [Watch the 40-second presentation (1080p MP4 with audio)](docs/demo.mp4)

## What it does

- **A fair schedule.** Weekdays walk the roster in order and carry over from
  week to week. The weekend (Saturday and Sunday, one shift) goes to that
  week's Wednesday person. Over as many weeks as there are people, everyone
  gets the same number of weekdays and exactly one weekend.
- **Today at a glance.** The page leads with who is on today and the next
  seven days, then a month calendar you can page through.
- **Cover requests.** Sign in, ask for cover on one of your shifts with an
  optional note, and it shows under "Open Cover Requests" until a teammate takes
  it. The person covering can hand it back; the requester can cancel an open
  request.
- **Time off in one go.** Ask for cover on every shift you have between two
  dates, such as a holiday. A weekend counts once.
- **A daily Slack recap.** Around 07:00 UTC the app posts who is on today and
  tomorrow (with Slack mentions), the number of open, unassigned Intercom
  conversations, and the shifts that still need cover. Both Slack and Intercom
  are optional.

## Why it is a good Spacefast example

Each feature uses one platform piece, with no glue code:

| Piece | Where |
| --- | --- |
| **SpacePress tables with access rules.** Cover requests and sent recaps are SQL tables. Anyone who can open the Space reads requests; only server code writes them. | `sp/schema.ts` |
| **Actions.** Asking for, taking, handing back and withdrawing cover are server actions with their own access rule (`authenticated`), rate limits, validation, and errors with stable codes the page shows as is. | `sp/actions.ts` |
| **Server-rendered TSX pages.** The page is TSX compiled to PHP and rendered on each request. Forms post straight to actions, and `useFormState` shows their results and errors. | `sp/app/page.tsx` |
| **Plain TypeScript that compiles to PHP.** The rotation rule is integer date math in ordinary TypeScript. The same file runs in the server build and in Node's test runner. | `sp/lib/rotation.ts` |
| **Sign in with Spacefast.** Visitors sign in with their Spacefast account; no passwords or user tables to manage. | `sp/lib/identity.ts` |
| **Platform crons.** One line in `sf.jsonc` calls the recap route every hour. | `sf.jsonc` |
| **Connectors with pinned arguments.** The Intercom role allows one tool and pins its arguments on the server, so the page can only ever ask "how many open, unassigned conversations?". | `sf.jsonc` |
| **Connector runs from server code.** The recap posts to Slack by running a connector tool through the Spacefast API, with no Slack token in the app. | `sp/app/api/recap/route.ts` |
| **Secret Space variables.** The API key for that run is a write-only Space variable read on the server. | `SF_RECAP_KEY` |
| **Git push deploys.** Push to the Space's Git remote and Spacefast builds and publishes it. | |

## Quick start

You need Node.js 22 or later and the [Spacefast CLI](https://spacefast.com/docs/cli)
(`sf`), signed in.

```bash
npm install
npx spacepress check   # compile and type-check the app
npm test               # unit tests for the rotation and the recap
```

Edit `sp/config.ts` (see [Configuration](#configuration)), then publish:

```bash
sf publish
```

The first publish creates a Space and links this folder to it (in
`.spacefast/`). To deploy with `git push` from then on, add the Space's
signed Git remote once:

```bash
sf git origin
git push spacefast main
```

Open the Space, choose **Sign In with Spacefast**, and if your Spacefast
profile name matches a roster entry, you see your shifts.

## Configuration

Everything lives in `sp/config.ts`:

| Setting | What it is |
| --- | --- |
| `TEAM_NAME` | Shown in the header, the footer, and the Slack recap. |
| `ROSTER` | The people on the rotation, in order. Each has a `key` (short and stable: cover requests store it), the `name` the page shows, their `spacefastName` (their Spacefast profile name, used to recognize them at sign-in), an optional `email`, and an optional Slack member ID `slackId` for mentions. Use `""` for the optional fields. |
| `START` | The Monday the rotation starts. The first person in `ROSTER` takes it. |
| `WEEKEND_OWNER_WEEKDAY` | Whose weekday also takes the weekend: `0` is Monday, `4` Friday. Defaults to `2`, Wednesday. |
| `WEEKDAY_DUTY`, `WEEKEND_DUTY` | What the person on duty is expected to do, shown on the page. |
| `SLACK_TOOL_ADDRESS`, `SLACK_CHANNEL` | Where the recap goes. Empty turns the recap off. |
| `RECAP_FIRST_HOUR`, `RECAP_LAST_HOUR` | The UTC hours the recap may post in. It posts once, in the first hourly run from `RECAP_FIRST_HOUR`, and later runs retry a failed post until `RECAP_LAST_HOUR`. |
| `INTERCOM_ROLE` | The connector role that reads the Intercom queue. Empty leaves the queue line out. |

The roster ships with made-up people. Replace them before you publish.

The look is plain CSS in `sp/app/app.css`. Colors, the font stack and the
corner radius are custom properties at the top, with a light and a dark set
that follow the visitor's system setting.

`sp/_generated/` is written by `npx spacepress build` (and by Spacefast's
build). It holds the database migrations and generated types; commit it after
you change `sp/schema.ts`.

## The Slack recap (optional)

The recap posts as a Slack bot that can do one thing: write messages.

1. **Create a Slack app** for your workspace with a bot token that has only the
   `chat:write` scope, and install it.
2. **Connect it to Spacefast.** In your team's **Connectors**, add Slack and
   choose the Web API (OpenAPI) version, then connect it with the bot token.
   Note the connection's ID (`cxn_...`); `sf connectors connections list`
   shows it.
3. **Create an API key that can only run that connection:**

   ```bash
   sf api-keys create --name support-recap --preset team_admin --connection cxn_...
   ```

   A key limited to a connection holds only connector actions on it
   (`connectors:execute` and friends), whatever the preset, so it cannot read
   or change anything else on your team.
4. **Store the key as a secret Space variable** named `SF_RECAP_KEY`:

   ```bash
   printf %s "$KEY" | sf env set SF_RECAP_KEY --value-from-stdin --secret
   ```

5. **Invite the bot to the channel** (`/invite @your-bot` in Slack). Slack
   refuses posts to channels the bot is not in.
6. **Set** `SLACK_TOOL_ADDRESS = "cxn_.../chat.chatPostMessage"` and
   `SLACK_CHANNEL` in `sp/config.ts`, and publish.

To post right away instead of waiting for the morning, sign in as someone on
the roster and open `/api/recap?force=1`. The cron itself can be run with
`sf crons run /api/recap`; outside the recap hours it answers "Not recap time."

Why a connector run and not a connector role? A team connector role refuses
writes from a request with no signed-in team member, and a cron request has
none. A connector run is authorized by its API key instead, and the key can
only reach the Slack connection.

Without Slack configured, the hourly cron still calls the route, which answers
at once and does nothing. Remove the `crons` entry from `sf.jsonc` if you will
not use the recap.

## The Intercom queue count (optional)

1. **Connect Intercom.** In your team's **Connectors**, add Intercom (its MCP
   server) and connect it with an Intercom access token.
2. **Declare the role.** Uncomment the `intercom` role in `sf.jsonc`. If your
   team registered the connector under a slug other than `intercom`, change
   `connector` to match.
3. **Set** `INTERCOM_ROLE = "intercom"` in `sp/config.ts`, and publish. If the
   publish receipt says the role still needs an account, bind it with
   `sf connectors bind intercom cxn_...`.

The role allows one tool, `search_conversations`, and pins its arguments to
open, unassigned conversations with one result per page. Spacefast applies the
pins on the server, so nothing on the page can widen the query, and the app
reads only the total count. If the count cannot be read one morning, the recap
says so instead of failing.

## Who is who: sign-in by display name

Sign in with Spacefast gives the app a per-Space account and the person's
Spacefast profile name, but not their email address. So the app recognizes
people by **profile name**: when someone signs in, it compares their display
name (ignoring case and surrounding spaces) with `spacefastName` in the roster.
An email in the roster is checked first, for setups where the sign-in does
carry one.

The security implication: anyone can set their Spacefast profile name to
anything. If the Space is public, a stranger who names themselves after
someone on the roster could act as them: ask for cover on their shifts, take
open requests, or post the recap early with `?force=1`. The stakes are small
(no data beyond the schedule, nothing destructive), but you should still:

- **Keep the Space private to your team**, or share it only with the people on
  the rotation. Then only people you let in can sign in at all, and a name
  clash is a mistake to fix, not an attack.
- Use full names that are unique on your team.

## How the rotation works

Days are integers (days since 1970-01-01, UTC), so the rule is plain
arithmetic that compiles to PHP unchanged. For a day `z` on or after `START`:

```text
offset = z - START
week   = floor(offset / 7)
dow    = offset % 7                      // 0 = Monday ... 6 = Sunday
slot   = dow < 5 ? week * 5 + dow        // weekdays walk the roster
                 : week * 5 + WEEKEND_OWNER_WEEKDAY
person = ROSTER[slot % ROSTER.length]
```

With six people, each week is five consecutive people, so one person is off,
and the week after starts where this one ended. Over six weeks there are 30
weekday slots, five each, and six weekends, one each.

A weekend is one shift keyed by its Saturday: asking for cover on either day
asks for both, and whoever takes it covers both.

One caveat: if the roster has exactly 5 or 10 people, everyone lands on the
same weekday every week, so the same person would get every weekend. Pick a
roster size that is not a multiple of five, or change the weekend rule in
`scheduledIndex` in `sp/lib/rotation.ts`.

## Project layout

```text
sp/config.ts              everything you configure
sp/schema.ts              the covers and recaps tables
sp/actions.ts             request, take, hand back, withdraw, request a range
sp/lib/rotation.ts        the schedule and date math
sp/lib/identity.ts        matching a signed-in user to the roster
sp/lib/recap.ts           the Slack message and the Intercom count
sp/app/layout.tsx         page shell
sp/app/page.tsx           the page
sp/app/app.css            the styles and theme
sp/app/api/recap/route.ts the route the cron calls
sp/_generated/            written by spacepress build; commit it
sf.jsonc                  Spacefast config: the cron and connector roles
test/                     unit tests (node --test)
```

## License

MIT. See [LICENSE](LICENSE).
