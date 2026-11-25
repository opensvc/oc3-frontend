import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ObjectIcon, type ObjectKind } from "@/components/opensvc/ObjectIcon";
import { MenuIcon } from "@/components/ui/icons";

/** The destinations of the tab bar: what an on-call engineer reaches for first. */
const TABS: {
  to: "/" | "/nodes" | "/services" | "/requests";
  labelKey: string;
  icon: ObjectKind;
}[] = [
  { to: "/", labelKey: "mobile.tabs.home", icon: "dashboardView" },
  { to: "/nodes", labelKey: "mobile.tabs.nodes", icon: "node" },
  { to: "/services", labelKey: "mobile.tabs.services", icon: "service" },
  { to: "/requests", labelKey: "mobile.tabs.requests", icon: "form" },
];

const TAB =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] text-ink-muted aria-[current=page]:text-accent";

/**
 * The tab bar at the foot of a phone: the alerts of the dashboard, the nodes,
 * the services and the requests, a tap away, and the whole menu behind
 * "More". Above the home indicator of the phones that have one.
 */
export function MobileTabBar({ onMore, moreOpen }: { onMore: () => void; moreOpen: boolean }) {
  const { t } = useTranslation();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const current = (to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));
  return (
    <nav
      aria-label={t("mobile.tabs.label")}
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {TABS.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={current(tab.to) ? "page" : undefined}
          className={TAB}
        >
          <ObjectIcon kind={tab.icon} className="h-5 w-5" />
          {t(tab.labelKey)}
        </Link>
      ))}
      <button
        type="button"
        aria-expanded={moreOpen}
        aria-controls="app-drawer"
        onClick={onMore}
        className={TAB}
      >
        <MenuIcon className="h-5 w-5" />
        {t("mobile.tabs.more")}
      </button>
    </nav>
  );
}
