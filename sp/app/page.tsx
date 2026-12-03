import { f } from "spacepress";
import { useFormState, type PageProps } from "spacepress/app";
import { cancelCover, releaseCover, requestCover, requestCoverRange, takeCover } from "../actions";
import { ROSTER, START, WEEKDAY_DUTY, WEEKEND_DUTY, WEEKEND_OWNER_WEEKDAY } from "../config";
import { displayNameForUser, memberKeyForUser } from "../lib/identity";
import {
  dayNumber,
  isoOf,
  isWeekend,
  longDate,
  memberByKey,
  MONTHS,
  parseIso,
  scheduledMember,
  shiftEnd,
  shiftLabel,
  shiftStart,
  shortDate,
  today,
  weekday,
  WEEKDAYS,
  WEEKDAYS_SHORT,
} from "../lib/rotation";

export const search = { month: f.text().optional() };

export const metadata = { title: "Who's on support" };

interface CoverRow {
  id: number;
  day: string;
  requester: string;
  coveredBy: string | null;
  note: string | null;
  status: string;
}

interface Slot {
  z: number;
  iso: string;
  scheduled: string;
  onDuty: string;
  cover: CoverRow | null;
}

function nameOf(key: string | null | undefined): string {
  const m = memberByKey(key);
  return m ? m.name : "Nobody";
}

function slotOf(z: number, coverByDay: Record<string, CoverRow>): Slot {
  const iso = isoOf(z);
  const m = scheduledMember(z);
  const scheduled = m ? m.key : "";
  const cover = coverByDay[isoOf(shiftStart(z))] ?? null;
  const onDuty = cover && cover.status === "covered" && cover.coveredBy ? cover.coveredBy : scheduled;
  return { z, iso, scheduled, onDuty, cover };
}

export default async function Home({ search, user, db }: PageProps<"", { month?: string | null }>) {
  const uid = user ? user.id : 0;
  const t = today();
  const startZ = parseIso(START);

  const rows = await db.covers.list({ orderBy: { day: "asc" }, limit: 1000 });
  const coverByDay: Record<string, CoverRow> = {};
  for (const r of rows) {
    if (r.status === "open" || r.status === "covered") {
      coverByDay[r.day] = {
        id: r.id,
        day: r.day,
        requester: r.requester,
        coveredBy: r.coveredBy ?? null,
        note: r.note ?? null,
        status: r.status,
      };
    }
  }

  const me = memberKeyForUser(uid);

  const requestState = useFormState(requestCover);
  const rangeState = useFormState(requestCoverRange);
  const takeState = useFormState(takeCover);
  const cancelState = useFormState(cancelCover);
  const releaseState = useFormState(releaseCover);
  const errors: string[] = [];
  if (requestState.error) errors.push(requestState.error.message);
  if (rangeState.error) errors.push(rangeState.error.message);
  let rangeDone = "";
  const range = rangeState.result;
  if (range) {
    rangeDone =
      "Asked for cover on " +
      String(range.created) +
      (range.created === 1 ? " shift." : " shifts.") +
      (range.skipped > 0 ? " " + String(range.skipped) + " already had a request." : "");
  }
  if (takeState.error) errors.push(takeState.error.message);
  if (cancelState.error) errors.push(cancelState.error.message);
  if (releaseState.error) errors.push(releaseState.error.message);

  // Hero: today, or the first day once the rotation has not started yet.
  const heroZ = t < startZ ? startZ : t;
  const hero = slotOf(heroZ, coverByDay);
  const upcoming: Slot[] = [];
  for (let i = 1; i <= 7; i++) upcoming.push(slotOf(heroZ + i, coverByDay));

  // Open requests from today on.
  const openRequests: CoverRow[] = [];
  for (const r of rows) {
    if (r.status === "open" && shiftEnd(parseIso(r.day)) >= t) {
      openRequests.push({
        id: r.id,
        day: r.day,
        requester: r.requester,
        coveredBy: null,
        note: r.note ?? null,
        status: r.status,
      });
    }
  }

  // The signed-in person's next shifts: their own, and the ones they took.
  const myShifts: Slot[] = [];
  if (me !== "") {
    // One row per shift: a weekend's Saturday and Sunday are one shift.
    let z = shiftStart(t < startZ ? startZ : t);
    const until = z + 70;
    while (z < until && myShifts.length < 8) {
      const s = slotOf(z, coverByDay);
      if (s.scheduled === me || s.onDuty === me) myShifts.push(s);
      z = shiftEnd(z) + 1;
    }
  }

  // Month calendar.
  const heroIso = isoOf(heroZ);
  let year = parseInt(heroIso.slice(0, 4), 10);
  let month = parseInt(heroIso.slice(5, 7), 10);
  const wanted = search.month ?? "";
  if (wanted.length === 7 && parseIso(wanted + "-01") >= 0) {
    year = parseInt(wanted.slice(0, 4), 10);
    month = parseInt(wanted.slice(5, 7), 10);
  }
  const firstZ = dayNumber(year, month, 1);
  const nextFirstZ = month === 12 ? dayNumber(year + 1, 1, 1) : dayNumber(year, month + 1, 1);
  const prevFirstZ = month === 1 ? dayNumber(year - 1, 12, 1) : dayNumber(year, month - 1, 1);
  const lead = weekday(firstZ);
  const cells: (Slot | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let z = firstZ; z < nextFirstZ; z++) cells.push(slotOf(z, coverByDay));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (Slot | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const prevMonth = isoOf(prevFirstZ).slice(0, 7);
  const nextMonth = isoOf(nextFirstZ).slice(0, 7);

  const heroWeekend = isWeekend(hero.z);

  return (
    <div className="page">
      <section className="account" aria-label="Your account">
        {uid <= 0 && (
          <p>
            <a className="button button-primary" href="/__spacefast/sign-in?return=/">
              Sign in with Spacefast
            </a>
          </p>
        )}
        {uid > 0 && me === "" && (
          <p className="whoami">
            Signed in as <strong>{displayNameForUser(uid)}</strong>, who isn't on the rotation
          </p>
        )}
        {me !== "" && (
          <p className="whoami">
            Signed in as <strong>{nameOf(me)}</strong>
          </p>
        )}
      </section>

      {errors.length > 0 && (
        <div className="alert" role="alert">
          {errors.map((e) => (
            <p>{e}</p>
          ))}
        </div>
      )}

      <section className="hero" aria-labelledby="today-heading">
        <p className="eyebrow" id="today-heading">
          {t < startZ ? "First shift · " + longDate(heroZ) : "On support today · " + longDate(heroZ)}
        </p>
        <h1 className="daylight">{nameOf(hero.onDuty)}</h1>
        {hero.cover && hero.cover.status === "covered" && (
          <p className="hero-note">Covering for {nameOf(hero.scheduled)}</p>
        )}
        {hero.cover && hero.cover.status === "open" && (
          <p className="hero-note hero-warn">{nameOf(hero.scheduled)} asked for cover today. Can you take it?</p>
        )}
        <p className="hero-rule">
          {heroWeekend ? "Weekend: " + WEEKEND_DUTY : "Weekday: " + WEEKDAY_DUTY}
        </p>

        <ol className="upcoming" aria-label="Next seven days">
          {upcoming.map((s) => (
            <li className={isWeekend(s.z) ? "upcoming-day is-weekend" : "upcoming-day"}>
              <span className="upcoming-date">{shortDate(s.z)}</span>
              <span className="upcoming-name">{nameOf(s.onDuty)}</span>
              {s.cover && s.cover.status === "open" && <span className="tag tag-open">Needs cover</span>}
              {s.cover && s.cover.status === "covered" && <span className="tag">Swapped</span>}
            </li>
          ))}
        </ol>
      </section>

      <section className="panel" aria-labelledby="open-heading">
        <h2 id="open-heading">Needs cover</h2>
        {openRequests.length === 0 && <p className="muted">Every shift has someone. Nice.</p>}
        {openRequests.length > 0 && (
          <ul className="rows">
            {openRequests.map((r) => (
              <li className="row">
                <div className="row-main">
                  <strong>{shiftLabel(parseIso(r.day))}</strong>
                  <span className="muted">
                    {nameOf(r.requester)} needs someone{r.note ? " · " + r.note : ""}
                  </span>
                </div>
                {me !== "" && me !== r.requester && (
                  <form action={takeCover}>
                    <input type="hidden" name="id" value={String(r.id)} />
                    <button className="button button-primary">I'll cover it</button>
                  </form>
                )}
                {me !== "" && me === r.requester && (
                  <form action={cancelCover}>
                    <input type="hidden" name="id" value={String(r.id)} />
                    <button className="button">Withdraw</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {me !== "" && (
        <section className="panel" aria-labelledby="mine-heading">
          <h2 id="mine-heading">Your next shifts</h2>
          <form action={requestCoverRange} className="range-form">
            <p className="range-title">Away for a while? Ask for cover on all your shifts at once.</p>
            <div className="range-fields">
              <label>
                <span>First day off</span>
                <input name="from" type="date" required min={isoOf(t)} />
              </label>
              <label>
                <span>Last day off</span>
                <input name="to" type="date" required min={isoOf(t)} />
              </label>
              <label className="range-note">
                <span>Note (optional)</span>
                <input name="note" type="text" maxLength={280} placeholder="Holiday" autoComplete="off" />
              </label>
              <button className="button button-primary">Ask for cover</button>
            </div>
            {rangeDone !== "" && (
              <p className="range-done" role="status">
                {rangeDone}
              </p>
            )}
          </form>
          {myShifts.length === 0 && <p className="muted">Nothing in the next ten weeks.</p>}
          <ul className="rows">
            {myShifts.map((s) => (
              <li className="row">
                <div className="row-main">
                  <strong>{shiftLabel(s.z)}</strong>
                  {s.onDuty === me && s.scheduled !== me && (
                    <span className="muted">You're covering for {nameOf(s.scheduled)}</span>
                  )}
                  {s.scheduled === me && s.cover && s.cover.status === "covered" && (
                    <span className="muted">{nameOf(s.cover.coveredBy)} is covering for you</span>
                  )}
                  {s.scheduled === me && s.cover && s.cover.status === "open" && (
                    <span className="muted">Waiting for someone to take it</span>
                  )}
                  {s.scheduled === me && !s.cover && isWeekend(s.z) && <span className="muted">Both days, one request</span>}
                </div>
                {s.scheduled === me && !s.cover && (
                  <form action={requestCover} className="ask-form">
                    <input type="hidden" name="day" value={s.iso} />
                    <label className="sr-only" htmlFor={"note-" + s.iso}>
                      Note for {shiftLabel(s.z)}
                    </label>
                    <input
                      id={"note-" + s.iso}
                      name="note"
                      type="text"
                      maxLength={280}
                      placeholder="Why? (optional)"
                      autoComplete="off"
                    />
                    <button className="button">Ask for cover</button>
                  </form>
                )}
                {s.onDuty === me && s.scheduled !== me && s.cover && (
                  <form action={releaseCover}>
                    <input type="hidden" name="id" value={String(s.cover.id)} />
                    <button className="button">Hand it back</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel" aria-labelledby="calendar-heading">
        <div className="calendar-head">
          <h2 id="calendar-heading">
            {MONTHS[month - 1]} {String(year)}
          </h2>
          <nav className="calendar-nav" aria-label="Months">
            <a className="button" href={"/?month=" + prevMonth}>
              Previous
            </a>
            <a className="button" href={"/?month=" + nextMonth}>
              Next
            </a>
          </nav>
        </div>
        <div className="calendar-scroll">
          <table className="calendar">
            <thead>
              <tr>
                {WEEKDAYS_SHORT.map((d) => (
                  <th scope="col">{d}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr>
                  {week.map((s) =>
                    s ? (
                      <td
                        className={
                          "day" +
                          (isWeekend(s.z) ? " is-weekend" : "") +
                          (s.z === t ? " is-today" : "") +
                          (s.z < t ? " is-past" : "")
                        }
                      >
                        <span className="day-num">{s.iso.slice(8, 10).replace(/^0/, "")}</span>
                        {s.onDuty !== "" && <span className="day-name">{nameOf(s.onDuty)}</span>}
                        {s.cover && s.cover.status === "open" && <span className="dot dot-open" title="Needs cover" />}
                        {s.cover && s.cover.status === "covered" && (
                          <span className="day-swap">for {nameOf(s.scheduled)}</span>
                        )}
                        {s.onDuty === me && me !== "" && <span className="sr-only">(you)</span>}
                      </td>
                    ) : (
                      <td className="day is-empty" />
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel rules" aria-labelledby="rules-heading">
        <h2 id="rules-heading">How it works</h2>
        <div className="rules-grid">
          <div>
            <h3>Weekdays</h3>
            <p>
              One person owns the support queue each day, in order: {ROSTER.map((m) => m.name).join(", ")}. The
              order carries over week to week.
            </p>
            <p>{WEEKDAY_DUTY}</p>
          </div>
          <div>
            <h3>Weekends</h3>
            <p>
              {WEEKDAYS[WEEKEND_OWNER_WEEKDAY]}'s person also takes that Saturday and Sunday.
              {ROSTER.length % 5 !== 0 ? " Everyone gets one weekend every " + String(ROSTER.length) + " weeks." : ""}
            </p>
            <p>A weekend is one shift: ask for cover once, and whoever takes it does both days.</p>
            <p>{WEEKEND_DUTY}</p>
          </div>
          <div>
            <h3>Swapping</h3>
            <p>
              Off that day? Ask for cover on your shift. It shows up under Needs cover until someone takes it, and stays
              yours until then.
            </p>
            <p>There's no holiday calendar: ask for cover on your own days off, a single shift or a whole range.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
