import { LanguageSwitcher, useT } from "@nextcupfree/ui";
import { Link, NavLink, Outlet } from "react-router";
import { PushResync } from "../features/push/index.ts";
import { InAppBrowserBanner } from "./InAppBrowserBanner.tsx";
import { appMessages } from "./messages.ts";
import { UpdateBanner } from "./UpdateBanner.tsx";
import "./app.css";

/** Page frame: navigation, global banners, content, footer. */
export function Layout() {
  const t = useT(appMessages);
  return (
    <div className="ncf-app">
      <PushResync />
      <header className="ncf-app__header">
        <nav className="ncf-app__nav" aria-label={t("nav.main")}>
          <NavLink to="/" end className="ncf-app__nav-link">
            {t("nav.myCards")}
          </NavLink>
          <NavLink to="/settings" className="ncf-app__nav-link">
            {t("nav.settings")}
          </NavLink>
        </nav>
        <LanguageSwitcher />
      </header>
      <div className="ncf-app__banners">
        <UpdateBanner />
        <InAppBrowserBanner />
      </div>
      <main className="ncf-app__main">
        <Outlet />
      </main>
      <footer className="ncf-app__footer">
        <Link to="/privacy">{t("footer.privacy")}</Link>
      </footer>
    </div>
  );
}
