import { LanguageSwitcher, useT } from "@nextcupfree/ui";
import type { ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { appMessages } from "./messages.ts";
import { UpdateBanner } from "./UpdateBanner.tsx";
import "./app.css";

/** Page frame: navigation, global banners, content, footer. */
export function Layout({ banners }: { banners?: ReactNode }) {
  const t = useT(appMessages);
  return (
    <div className="ncf-app">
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
        {banners}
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
