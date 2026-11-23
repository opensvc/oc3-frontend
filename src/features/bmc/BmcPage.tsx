import { useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ObjectIcon } from "@/components/opensvc/ObjectIcon";
import { TabList } from "@/components/ui/Tabs";
import { tabPanelProps, useTabsId } from "@/components/ui/tabs-ids";
import { useHasPrivilege } from "@/lib/api/effective-privileges";
import { useBmcStatus, BMC_SECTIONS, type BmcSection } from "./bmc-api";
import { CredentialsTab, PollersTab, RulesTab } from "./BmcAdminTabs";
import { DiscoveryTab } from "./BmcDiscoveryTab";
import { EndpointsTab } from "./BmcEndpointsTab";
import { EventsTab } from "./BmcEventsTab";

/**
 * The BMC of the servers (HPE iLO, Dell iDRAC…): the pollers read them by Redfish
 * and the collector sets the properties of their node from what they report, by
 * the rules of the properties, once an operator approved the first changes. The
 * page shows only when the collector enables the integration (bmc.enable); the
 * pollers and the credentials profiles are a Manager's, the API serving them to a
 * Manager only. The tab and the selected BMC live in the URL; the tab under its
 * own key, `section`, since opening a record elsewhere clears `tab`. The events
 * tab lists the entries of the logs of events of the servers (IML, SEL).
 */
export function BmcPage() {
  const { t } = useTranslation();
  const search = useSearch({ from: "/bmc" });
  const navigate = useNavigate({ from: "/bmc" });
  const status = useBmcStatus();
  const manager = useHasPrivilege(["Manager"]);
  const tabsId = useTabsId();
  const enabled = status.data?.enabled === true;
  const sections = BMC_SECTIONS.filter(
    (s) => manager || (s !== "pollers" && s !== "credentials" && s !== "discovery"),
  );
  const active = sections.find((s) => s === search.section) ?? "endpoints";

  return (
    <section>
      <h1 className="mb-3 flex items-center gap-2 text-title font-semibold">
        <ObjectIcon kind="bmc" className="h-5 w-5" />
        {t("bmc.title")}
      </h1>
      <p className="mb-3 max-w-3xl text-ink-muted">{t("bmc.intro")}</p>
      {status.isPending ? (
        <p className="text-ink-muted">{t("list.loading")}</p>
      ) : !enabled ? (
        <p className="text-ink-muted">{t("bmc.disabled")}</p>
      ) : (
        <>
          {manager && status.data?.pollers === 0 && (
            <p className="mb-3 text-state-warn">▲ {t("bmc.noPoller")}</p>
          )}
          <div className="mb-4">
            <TabList
              tabs={sections.map((key) => ({ key, label: t(`bmc.tabs.${key}`) }))}
              active={active}
              onChange={(key) => {
                // each tab its own list: its sort, filters and record open
                // come back from its saved settings, not from the other tab
                void navigate({
                  search: () => ({
                    section: key === "endpoints" ? undefined : (key as BmcSection),
                  }),
                });
              }}
              label={t("bmc.title")}
              idPrefix={tabsId}
            />
          </div>
          <div {...tabPanelProps(tabsId, active)} className="outline-none">
            {active === "endpoints" && <EndpointsTab />}
            {active === "events" && <EventsTab />}
            {active === "discovery" && <DiscoveryTab />}
            {active === "pollers" && <PollersTab />}
            {active === "credentials" && <CredentialsTab />}
            {active === "rules" && <RulesTab manager={manager} />}
          </div>
        </>
      )}
    </section>
  );
}
