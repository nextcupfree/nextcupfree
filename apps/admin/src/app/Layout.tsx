import { LanguageSwitcher, useT } from "@nextcupfree/ui";
import { NavLink, Outlet } from "react-router";
import { appMessages } from "./messages.ts";
import { useSession } from "./session.tsx";
import { PaidPeriodBanner } from "./PaidPeriodBanner.tsx";
import { TrialBanner } from "./TrialBanner.tsx";
import { UpdateBanner } from "./UpdateBanner.tsx";
import "./app.css";

type NavItem = { to: string; label: keyof typeof appMessages.ru; ownerOnly?: boolean };

const navItems: NavItem[] = [
  { to: "/registers", label: "nav.register" },
  { to: "/setup", label: "nav.setup", ownerOnly: true },
  { to: "/programs", label: "nav.programs", ownerOnly: true },
  { to: "/card-imports", label: "nav.cardImports", ownerOnly: true },
  { to: "/staff", label: "nav.staff", ownerOnly: true },
  { to: "/broadcasts", label: "nav.broadcasts", ownerOnly: true },
  { to: "/reports", label: "nav.reports", ownerOnly: true },
  { to: "/plan", label: "nav.plan", ownerOnly: true },
  { to: "/operations", label: "nav.operations" },
  { to: "/account", label: "nav.account" },
];

/** Signed-in frame: Business name, navigation by role, banners, content. */
export function Layout() {
  const t = useT(appMessages);
  const { state } = useSession();
  const signedIn = state.status === "signed-in" ? state : null;
  const owner = signedIn?.staff.role === "owner";
  return (
    <div className="ncf-admin">
      <header className="ncf-admin__header">
        {signedIn ? <strong className="ncf-admin__business">{signedIn.business.name}</strong> : <strong>nextcupfree</strong>}
        <LanguageSwitcher />
      </header>
      {signedIn ? (
        <nav className="ncf-admin__nav" aria-label={t("nav.main")}>
          {navItems
            .filter((item) => owner || !item.ownerOnly)
            .map((item) => (
              <NavLink key={item.to} to={item.to} className="ncf-admin__nav-link">
                {t(item.label)}
              </NavLink>
            ))}
        </nav>
      ) : null}
      <div className="ncf-admin__banners">
        <UpdateBanner />
        {owner ? <TrialBanner trial={signedIn.business.trial} /> : null}
        {owner ? <PaidPeriodBanner paidPeriod={signedIn.business.paidPeriod} /> : null}
      </div>
      <main className="ncf-admin__main">
        <Outlet />
      </main>
    </div>
  );
}
