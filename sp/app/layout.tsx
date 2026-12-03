import type { LayoutProps } from "spacepress/app";
import { RECAP_FIRST_HOUR, SLACK_CHANNEL, SLACK_TOOL_ADDRESS, TEAM_NAME } from "../config";
import { displayNameForUser, memberKeyForUser } from "../lib/identity";
import { memberByKey, memberInitial, memberTone } from "../lib/rotation";
import "./app.css";

export const template = "blank";

export const metadata = {
  title: { default: "Support Rotation", template: "%s · " + TEAM_NAME + " Support" },
  description: "Who is on the support queue today, upcoming shifts, and how to swap.",
  robots: { index: false, follow: false },
  links: [{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
};

function formatHour(hour: number): string {
  return (hour < 10 ? "0" + String(hour) : String(hour)) + ":00 UTC";
}

export default function Layout({ children, user }: LayoutProps) {
  const uid = user ? user.id : 0;
  const me = memberKeyForUser(uid);
  const member = me !== "" ? memberByKey(me) : null;
  const fallbackName = uid > 0 && !member ? displayNameForUser(uid) : "";
  const hasRecap = SLACK_TOOL_ADDRESS !== "" && SLACK_CHANNEL !== "";

  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <nav className="brand-nav" aria-label="Breadcrumb">
          <a className="brand" href="/" aria-label={TEAM_NAME + " Support Rotation"}>
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="2.25" y="3.25" width="11.5" height="10.5" rx="2.25" />
                <path d="M2.25 6.5h11.5M5.5 1.75v2.5M10.5 1.75v2.5" strokeLinecap="round" />
              </svg>
            </span>
            <span className="brand-name">{TEAM_NAME}</span>
            <span className="brand-sep" aria-hidden="true">/</span>
            <span className="brand-tag">Support</span>
          </a>
        </nav>

        <div className="masthead-actions">
          {uid <= 0 && (
            <a className="button button-secondary button-sm" href="/__spacefast/sign-in?return=/">
              Sign In with Spacefast
            </a>
          )}
          {member && (
            <a className="account-pill" href="#your-shifts" title="Jump to your upcoming shifts">
              <span className={"avatar avatar-sm tone-" + memberTone(me)} aria-hidden="true">
                {memberInitial(me)}
              </span>
              <span className="account-name">{member.name}</span>
            </a>
          )}
          {uid > 0 && !member && (
            <span className="account-pill is-static" title="Your Spacefast account isn't on the rotation">
              <span className="avatar avatar-sm tone-gray" aria-hidden="true">
                {fallbackName.length > 0 ? fallbackName.slice(0, 1).toUpperCase() : "?"}
              </span>
              <span className="account-name">{fallbackName}</span>
              <span className="account-role">Viewer</span>
            </span>
          )}
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="footer">
        <p className="footer-left">{TEAM_NAME} · Support Rotation</p>
        <p className="footer-right">
          {hasRecap ? "All dates in UTC · Daily Slack recap at " + formatHour(RECAP_FIRST_HOUR) : "All dates in UTC"}
        </p>
      </footer>
    </div>
  );
}
