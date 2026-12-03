import type { LayoutProps } from "spacepress/app";
import { TEAM_NAME } from "../config";
import "./app.css";

export const template = "blank";

export const metadata = {
  title: { default: "Support rotation", template: "%s · Support rotation" },
  description: "Who is on the support queue today, and how to swap a shift.",
  robots: { index: false, follow: false },
  links: [{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
};

export default function Layout({ children }: LayoutProps) {
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">{TEAM_NAME}</span>
          <span className="brand-tag">Support rotation</span>
        </a>
      </header>
      <main id="main">{children}</main>
      <footer className="footer">
        <p>{TEAM_NAME} · Times are in UTC</p>
      </footer>
    </div>
  );
}
