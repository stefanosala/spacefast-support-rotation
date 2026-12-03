import { f } from "spacepress";
import { useFormState, type PageProps } from "spacepress/app";
import { cancelCover, releaseCover, requestCover, requestCoverRange, takeCover } from "../actions";
import { ROSTER, START, WEEKDAY_DUTY, WEEKEND_DUTY, WEEKEND_OWNER_WEEKDAY } from "../config";
import { memberKeyForUser } from "../lib/identity";
import {
  dayNumber,
  isoOf,
  isWeekend,
  longDate,
  memberByKey,
  memberInitial,
  memberTone,
  MONTHS,
  parseIso,
  relativeShift,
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

export const metadata = { title: "Who's on Support" };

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

function stepNumber(idx: number): string {
  const n = idx + 1;
  return n < 10 ? "0" + String(n) : String(n);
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
  if (takeState.error) errors.push(takeState.error.message);
  if (cancelState.error) errors.push(cancelState.error.message);
  if (releaseState.error) errors.push(releaseState.error.message);

  let successMessage = "";
  const range = rangeState.result;
  if (range) {
    successMessage =
      "Cover requested for " +
      String(range.created) +
      (range.created === 1 ? " shift." : " shifts.") +
      (range.skipped > 0 ? " " + String(range.skipped) + " already had a request." : "");
  } else if (requestState.result) {
    successMessage = "Cover requested. Your shift is now listed under Open Cover Requests.";
  } else if (takeState.result) {
    successMessage = "You're on it. That shift has been added to your schedule.";
  } else if (cancelState.result) {
    successMessage = "Cover request cancelled. That shift is back on your schedule.";
  } else if (releaseState.result) {
    successMessage = "Shift handed back. It's open for someone else to pick up.";
  }

  // Hero: today, or the first day before the rotation starts.
  const heroZ = t < startZ ? startZ : t;
  const hero = slotOf(heroZ, coverByDay);
  const heroWeekend = isWeekend(hero.z);
  const heroCover = hero.cover;
  const heroOpen = heroCover !== null && heroCover.status === "open";
  const heroCovered = heroCover !== null && heroCover.status === "covered";

  const upcoming: Slot[] = [];
  for (let i = 1; i <= 7; i++) upcoming.push(slotOf(heroZ + i, coverByDay));

  // Open cover requests from today on.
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

  // Signed-in teammate's next duty shift (their own or one they picked up).
  let myNextDuty: Slot | null = null;
  if (me !== "") {
    let z = shiftStart(t < startZ ? startZ : t);
    const until = z + 70;
    while (z < until && !myNextDuty) {
      const s = slotOf(z, coverByDay);
      if (s.onDuty === me) myNextDuty = s;
      z = shiftEnd(z) + 1;
    }
  }

  // Month calendar.
  const heroIso = isoOf(heroZ);
  const defaultYear = parseInt(heroIso.slice(0, 4), 10);
  const defaultMonth = parseInt(heroIso.slice(5, 7), 10);
  let year = defaultYear;
  let month = defaultMonth;
  const wanted = search.month ?? "";
  if (wanted.length === 7 && parseIso(wanted + "-01") >= 0) {
    year = parseInt(wanted.slice(0, 4), 10);
    month = parseInt(wanted.slice(5, 7), 10);
  }
  const isDefaultMonth = year === defaultYear && month === defaultMonth;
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

  const rangeExpanded = rangeState.error ? true : range ? true : false;
  const weekendOwnerDay = WEEKDAYS[WEEKEND_OWNER_WEEKDAY] ?? "Wednesday";

  return (
    <div className="page">
      {errors.length > 0 && (
        <div className="notice notice-error" role="alert">
          <svg className="notice-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM8 4.75a.75.75 0 0 1 .75.75v3a.75.75 0 0 1-1.5 0v-3A.75.75 0 0 1 8 4.75Zm0 6.5a.85.85 0 1 1 0-1.7.85.85 0 0 1 0 1.7Z" />
          </svg>
          <div>
            {errors.map((e) => (
              <p>{e}</p>
            ))}
          </div>
        </div>
      )}

      {successMessage !== "" && (
        <div className="notice notice-success" role="status">
          <svg className="notice-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm2.78 5.28-3.25 3.25a.75.75 0 0 1-1.06 0L5.22 8.78a.75.75 0 1 1 1.06-1.06L7 8.44l2.72-2.72a.75.75 0 1 1 1.06 1.06Z" />
          </svg>
          <p>{successMessage}</p>
        </div>
      )}

      <div className="hero-stack">
        <section className="hero" aria-labelledby="today-heading">
          <svg className="hero-ornament" viewBox="0 0 240 240" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="120" cy="120" r="108" />
            <circle cx="120" cy="120" r="76" />
            <circle cx="120" cy="120" r="44" />
            <path d="M120 12v216M12 120h216" />
          </svg>

          <div className="hero-top">
            <span className="status-pill" id="today-heading">
              <span
                className={
                  heroOpen
                    ? "status-dot status-dot-warn"
                    : t < startZ
                      ? "status-dot status-dot-idle"
                      : "status-dot status-dot-live"
                }
                aria-hidden="true"
              />
              {heroOpen ? "Needs cover today" : t < startZ ? "First shift up" : "On support today"}
            </span>
            <div className="hero-meta">
              <span className="hero-date">{longDate(heroZ)}</span>
              <span className="badge badge-ink">{heroWeekend ? "Weekend shift" : "Weekday shift"}</span>
            </div>
          </div>

          <div className="hero-body">
            <div className="hero-title-row">
              <h1 className="hero-name">{nameOf(hero.onDuty)}</h1>
              {me !== "" && hero.onDuty === me && <span className="status-pill">You're up</span>}
            </div>
            {heroCovered && <p className="hero-sub">Covering for {nameOf(hero.scheduled)}</p>}
            <p className="hero-rule">{heroWeekend ? WEEKEND_DUTY : WEEKDAY_DUTY}</p>
          </div>

          {heroOpen && heroCover && (
            <div className="hero-cover-bar">
              <div className="hero-cover-copy">
                <span className="dot-open" aria-hidden="true" />
                <span>
                  <strong>{nameOf(hero.scheduled)} asked for cover today.</strong>
                  {heroCover.note ? <span className="hero-cover-note">{" " + heroCover.note}</span> : null}
                </span>
              </div>
              {me !== "" && me !== hero.scheduled && (
                <form action={takeCover}>
                  <input type="hidden" name="id" value={String(heroCover.id)} />
                  <button className="button button-primary button-sm">Take Today's Shift</button>
                </form>
              )}
              {me !== "" && me === hero.scheduled && (
                <form action={cancelCover}>
                  <input type="hidden" name="id" value={String(heroCover.id)} />
                  <button className="button button-secondary button-sm">Cancel Request</button>
                </form>
              )}
              {uid <= 0 && (
                <a className="button button-primary button-sm" href="/__spacefast/sign-in?return=/">
                  Sign In to Cover
                </a>
              )}
            </div>
          )}
        </section>

        <section className="upcoming-wrap" aria-label="Next seven days">
          <div className="section-kicker">
            <span>Next 7 days</span>
            <span>{t < startZ ? "Opening week" : "Starting tomorrow"}</span>
          </div>
          <ol className="upcoming">
            {upcoming.map((s) => {
              const isMine = me !== "" && s.onDuty === me;
              const isOpen = s.cover !== null && s.cover.status === "open";
              const isSwapped = s.cover !== null && s.cover.status === "covered";
              return (
                <li className={"upcoming-day" + (isOpen ? " is-open" : isMine ? " is-me" : "")}>
                  <div className="upcoming-head">
                    <span className="upcoming-date">{shortDate(s.z)}</span>
                    {isWeekend(s.z) && <span className="upcoming-wknd">Wknd</span>}
                  </div>
                  <div className="upcoming-person">
                    <span className={"avatar avatar-xs tone-" + memberTone(s.onDuty)} aria-hidden="true">
                      {memberInitial(s.onDuty)}
                    </span>
                    <span className="upcoming-name">{nameOf(s.onDuty)}</span>
                  </div>
                  {(isOpen || isSwapped || isMine) && (
                    <div className="upcoming-tags">
                      {isOpen && (
                        <span className="upcoming-status upcoming-status-warn">
                          <span className="dot-open" aria-hidden="true" />
                          Needs cover
                        </span>
                      )}
                      {isSwapped && <span className="upcoming-status upcoming-status-muted">Swapped</span>}
                      {isMine && !isOpen && (
                        <span className="upcoming-status upcoming-status-live">
                          <span className="dot-live" aria-hidden="true" />
                          You
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>

      {openRequests.length === 0 ? (
        <section className="card card-compact" aria-labelledby="open-heading">
          <div className="all-clear">
            <div className="all-clear-main">
              <span className="icon-tile icon-tile-live" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M13.28 4.22a.75.75 0 0 1 0 1.06l-6.25 6.25a.75.75 0 0 1-1.06 0L2.72 8.28a.75.75 0 1 1 1.06-1.06L6.5 9.94l5.72-5.72a.75.75 0 0 1 1.06 0Z" />
                </svg>
              </span>
              <div className="all-clear-text">
                <strong id="open-heading">All Shifts Covered</strong>
                <span>Nobody needs cover right now. Open swap requests show up here.</span>
              </div>
            </div>
            <span className="badge badge-live">0 open</span>
          </div>
        </section>
      ) : (
        <section className="card" aria-labelledby="open-heading">
          <div className="card-head">
            <div className="card-title-group">
              <div className="card-title-line">
                <h2 id="open-heading">Open Cover Requests</h2>
                <span className="badge badge-warning">{String(openRequests.length)} open</span>
              </div>
              <p className="card-desc">Pick up a shift if you're free. Weekend requests cover both Saturday and Sunday.</p>
            </div>
          </div>
          <ul className="rows">
            {openRequests.map((r) => {
              const shiftZ = parseIso(r.day);
              const rel = relativeShift(shiftZ, t);
              return (
                <li className="row">
                  <div className="row-left">
                    <span className={"avatar avatar-md tone-" + memberTone(r.requester)} aria-hidden="true">
                      {memberInitial(r.requester)}
                    </span>
                    <div className="row-main">
                      <div className="row-title-line">
                        <strong>{shiftLabel(shiftZ)}</strong>
                        {isWeekend(shiftZ) && <span className="badge badge-neutral">Weekend</span>}
                        {rel !== "" && <span className="row-when">{rel}</span>}
                      </div>
                      <span className="row-meta">
                        Requested by {nameOf(r.requester)}
                        {r.note ? " · " + r.note : ""}
                      </span>
                    </div>
                  </div>
                  <div className="row-actions">
                    {me !== "" && me !== r.requester && (
                      <form action={takeCover}>
                        <input type="hidden" name="id" value={String(r.id)} />
                        <button className="button button-primary button-sm">Take Shift</button>
                      </form>
                    )}
                    {me !== "" && me === r.requester && (
                      <form action={cancelCover}>
                        <input type="hidden" name="id" value={String(r.id)} />
                        <button className="button button-outline button-sm">Cancel Request</button>
                      </form>
                    )}
                    {uid <= 0 && (
                      <a className="button button-outline button-sm" href="/__spacefast/sign-in?return=/">
                        Sign In to Take
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {uid <= 0 && (
        <section className="signin-callout" aria-label="Sign in to manage shifts">
          <div className="signin-copy">
            <strong>Need to swap a shift or cover for a teammate?</strong>
            <span>Sign in with Spacefast to view your upcoming shifts and request cover.</span>
          </div>
          <a className="button button-primary button-sm" href="/__spacefast/sign-in?return=/">
            Sign In with Spacefast
          </a>
        </section>
      )}

      <section className="card" id="calendar" aria-labelledby="calendar-heading">
        <div className="card-head">
          <div className="card-title-group">
            <h2 id="calendar-heading">
              {MONTHS[month - 1]} {String(year)}
            </h2>
            {me !== "" && (
              <p className="card-desc">
                {myNextDuty
                  ? "Next on duty: " +
                    shiftLabel(myNextDuty.z) +
                    (relativeShift(myNextDuty.z, t) !== ""
                      ? " (" + relativeShift(myNextDuty.z, t).toLowerCase() + ")"
                      : "")
                  : "No shifts scheduled in the next 10 weeks."}
              </p>
            )}
          </div>

          <div className="calendar-controls">
            <div className="calendar-legend" aria-hidden="true">
              <span className="legend-item">
                <span className="legend-swatch swatch-today" />
                Today
              </span>
              {me !== "" && (
                <span className="legend-item">
                  <span className="legend-swatch swatch-you" />
                  Your shifts
                </span>
              )}
              <span className="legend-item">
                <span className="legend-swatch swatch-open" />
                Needs cover
              </span>
            </div>

            <nav className="button-track" aria-label="Change month">
              <a className="track-button" href={"/?month=" + prevMonth}>
                ← Prev
              </a>
              {!isDefaultMonth && (
                <a className="track-button track-button-quiet" href="/">
                  Today
                </a>
              )}
              <a className="track-button" href={"/?month=" + nextMonth}>
                Next →
              </a>
            </nav>
          </div>
        </div>

        <div className="calendar-scroll">
          <table className="calendar">
            <thead>
              <tr>
                {WEEKDAYS_SHORT.map((d, idx) => (
                  <th scope="col" className={idx >= 5 ? "is-weekend-col" : undefined}>
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr>
                  {week.map((s) => {
                    if (!s) return <td className="day is-empty" />;
                    const shiftZ = shiftStart(s.z);
                    const isActiveShift = shiftEnd(shiftZ) >= t;
                    const isOpen = s.cover !== null && s.cover.status === "open";
                    const isCovered = s.cover !== null && s.cover.status === "covered";
                    const isMine = me !== "" && s.onDuty === me;
                    const isMyRegularShift = me !== "" && isActiveShift && s.scheduled === me && !s.cover;
                    const isMyOpenShift = me !== "" && isActiveShift && s.scheduled === me && isOpen && s.cover !== null;
                    const isMyCoveringShift =
                      me !== "" && isActiveShift && s.onDuty === me && s.scheduled !== me && isCovered && s.cover !== null;
                    const hasPopover = isMyRegularShift || isMyOpenShift || isMyCoveringShift;
                    const popoverId = "cover-" + s.iso;
                    const anchorId = "--day-" + s.iso;
                    const rel = hasPopover ? relativeShift(shiftZ, t) : "";
                    const cover = s.cover;
                    return (
                      <td
                        className={
                          "day" +
                          (isOpen ? " is-open" : isMine ? " is-me" : isWeekend(s.z) ? " is-weekend" : "") +
                          (s.z === t ? " is-today" : "") +
                          (s.z < t ? " is-past" : "")
                        }
                      >
                        <div className="day-top">
                          <span className="day-num">{s.iso.slice(8, 10).replace(/^0/, "")}</span>
                          <div className="day-top-right">
                            {s.z === t && <span className="day-today-tag">Today</span>}
                            {hasPopover && (
                              <button
                                type="button"
                                className={"day-help" + (isMyOpenShift ? " day-help-open" : "")}
                                popovertarget={popoverId}
                                style={{ anchorName: anchorId }}
                                aria-label={
                                  isMyRegularShift
                                    ? "Ask for cover on " + shiftLabel(shiftZ)
                                    : isMyOpenShift
                                      ? "Manage cover request for " + shiftLabel(shiftZ)
                                      : "Manage covered shift on " + shiftLabel(shiftZ)
                                }
                                title={
                                  isMyRegularShift
                                    ? "Ask for cover"
                                    : isMyOpenShift
                                      ? "Manage cover request"
                                      : "Shift options"
                                }
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <circle cx="12" cy="12" r="10" />
                                  <circle cx="12" cy="12" r="4" />
                                  <path d="m4.93 4.93 4.24 4.24" />
                                  <path d="m14.83 9.17 4.24-4.24" />
                                  <path d="m14.83 14.83 4.24 4.24" />
                                  <path d="m9.17 14.83-4.24 4.24" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>
                        {s.onDuty !== "" && (
                          <div className="day-person">
                            <span className={"avatar avatar-xs tone-" + memberTone(s.onDuty)} aria-hidden="true">
                              {memberInitial(s.onDuty)}
                            </span>
                            <span className="day-name">{nameOf(s.onDuty)}</span>
                          </div>
                        )}
                        {isOpen && (
                          <span className="day-open-label">
                            <span className="dot-open" aria-hidden="true" />
                            Needs cover
                          </span>
                        )}
                        {isCovered && <span className="day-swap">for {nameOf(s.scheduled)}</span>}
                        {isMine && <span className="sr-only">(you)</span>}

                        {hasPopover && (
                          <div
                            id={popoverId}
                            popover="auto"
                            className="day-popover"
                            style={{ positionAnchor: anchorId }}
                          >
                            <div className="day-popover-head">
                              <div className="day-popover-title-group">
                                <div className="day-popover-title-line">
                                  <strong className="day-popover-title">{shiftLabel(shiftZ)}</strong>
                                  {isWeekend(shiftZ) && <span className="badge badge-neutral">Weekend</span>}
                                  {isMyOpenShift && <span className="badge badge-warning">Needs cover</span>}
                                  {isMyCoveringShift && <span className="badge badge-live">Covering</span>}
                                </div>
                                {rel !== "" && <span className="day-popover-when">{rel}</span>}
                              </div>
                              <button
                                type="button"
                                className="day-popover-close"
                                popovertarget={popoverId}
                                popovertargetaction="hide"
                                aria-label="Close"
                              >
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                                  <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z" />
                                </svg>
                              </button>
                            </div>

                            {isMyRegularShift && (
                              <form action={requestCover} className="day-popover-form">
                                <p className="day-popover-copy">
                                  {isWeekend(shiftZ)
                                    ? "Both Saturday and Sunday — one request covers both days."
                                    : "Ask a teammate to pick up your shift."}
                                </p>
                                <input type="hidden" name="day" value={isoOf(shiftZ)} />
                                <label className="field-group">
                                  <span>Note (optional)</span>
                                  <input
                                    className="field-input"
                                    name="note"
                                    type="text"
                                    maxLength={280}
                                    placeholder="Holiday, offsite, travelling…"
                                    autoComplete="off"
                                  />
                                </label>
                                <div className="day-popover-actions">
                                  <button
                                    type="button"
                                    className="button button-secondary button-sm"
                                    popovertarget={popoverId}
                                    popovertargetaction="hide"
                                  >
                                    Cancel
                                  </button>
                                  <button className="button button-primary button-sm">Send Request</button>
                                </div>
                              </form>
                            )}

                            {isMyOpenShift && cover && (
                              <form action={cancelCover} className="day-popover-form">
                                <p className="day-popover-copy">
                                  Waiting for a teammate to pick this up
                                  {cover.note ? " · " + cover.note : "."}
                                </p>
                                <input type="hidden" name="id" value={String(cover.id)} />
                                <div className="day-popover-actions">
                                  <button
                                    type="button"
                                    className="button button-secondary button-sm"
                                    popovertarget={popoverId}
                                    popovertargetaction="hide"
                                  >
                                    Close
                                  </button>
                                  <button className="button button-outline button-sm">Cancel Request</button>
                                </div>
                              </form>
                            )}

                            {isMyCoveringShift && cover && (
                              <form action={releaseCover} className="day-popover-form">
                                <p className="day-popover-copy">
                                  You're covering for {nameOf(s.scheduled)}. Handing it back reopens the shift for the
                                  team.
                                </p>
                                <input type="hidden" name="id" value={String(cover.id)} />
                                <div className="day-popover-actions">
                                  <button
                                    type="button"
                                    className="button button-secondary button-sm"
                                    popovertarget={popoverId}
                                    popovertargetaction="hide"
                                  >
                                    Keep Shift
                                  </button>
                                  <button className="button button-outline button-sm">Hand Back</button>
                                </div>
                              </form>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {me !== "" && (
          <div className="calendar-footer">
            <details className="bulk-cover" open={rangeExpanded ? true : undefined}>
              <summary className="bulk-cover-trigger">
                <span className="bulk-cover-hint">
                  Need cover for a single day? Click the help icon on any of your shifts.
                </span>
                <span className="button button-secondary button-sm bulk-cover-btn">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <path d="M16 2v4M8 2v4M3 10h18M8 14h8" />
                  </svg>
                  <span>Request Bulk Cover</span>
                </span>
              </summary>
              <div className="bulk-cover-panel">
                <p className="bulk-cover-panel-desc">Cover all your shifts across a date range at once.</p>
                <form action={requestCoverRange}>
                  <div className="range-fields">
                    <label className="field-group">
                      <span>First day away</span>
                      <input className="field-input" name="from" type="date" required min={isoOf(t)} />
                    </label>
                    <label className="field-group">
                      <span>Last day away</span>
                      <input className="field-input" name="to" type="date" required min={isoOf(t)} />
                    </label>
                    <label className="field-group range-note-group">
                      <span>Note (optional)</span>
                      <input
                        className="field-input"
                        name="note"
                        type="text"
                        maxLength={280}
                        placeholder="Holiday, offsite, travelling…"
                        autoComplete="off"
                      />
                    </label>
                    <button className="button button-primary">Request Cover</button>
                  </div>
                </form>
              </div>
            </details>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="rules-heading">
        <div className="card-head">
          <div className="card-title-group">
            <h2 id="rules-heading">How the Rotation Works</h2>
            <p className="card-desc">
              {String(ROSTER.length)} teammates in steady order
              {ROSTER.length % 5 !== 0 ? " — one weekend every " + String(ROSTER.length) + " weeks." : "."}
            </p>
          </div>
        </div>

        <ol className="roster-strip" aria-label="Rotation order">
          {ROSTER.map((m, idx) => (
            <li className={hero.onDuty === m.key ? "roster-chip is-active" : "roster-chip"}>
              <span className={"avatar avatar-sm tone-" + memberTone(m.key)} aria-hidden="true">
                {memberInitial(m.key)}
              </span>
              <span>{m.name}</span>
              <span className="roster-step">{stepNumber(idx)}</span>
            </li>
          ))}
        </ol>

        <div className="rules-grid">
          <div className="rule-block">
            <h3>Weekdays</h3>
            <p>
              One person owns the support queue each weekday, stepping through the roster in order across weeks.{" "}
              {WEEKDAY_DUTY}
            </p>
          </div>
          <div className="rule-block">
            <h3>Weekends</h3>
            <p>
              Whoever takes {weekendOwnerDay} also covers that Saturday and Sunday. {WEEKEND_DUTY}
            </p>
          </div>
          <div className="rule-block">
            <h3>Swaps & Time Off</h3>
            <p>
              Taking a day off or holiday? Request cover for a single shift or a whole date range. Weekends count as one
              shift. It stays yours until a teammate picks it up.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
