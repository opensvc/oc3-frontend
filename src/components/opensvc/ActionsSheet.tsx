import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "@/components/ui/BottomSheet";
import type { MenuItem } from "@/components/ui/MenuButton";
import { CaretRightIcon } from "@/components/ui/icons";
import { normalizeSearch } from "@/lib/label-search";

/** Names of the objects acted on listed in the head of the sheet; the others counted. */
const NAMES_SHOWN = 3;

/** A badge of what an action costs. */
export function ImpactBadge({ badge }: { badge: NonNullable<MenuItem["badges"]>[number] }) {
  return (
    <span
      className={`rounded-(--radius-control) border px-1 text-[0.625rem] leading-4 font-medium whitespace-nowrap ${
        badge.tone === "down"
          ? "border-state-down text-state-down"
          : "border-state-warn text-state-warn"
      }`}
    >
      {badge.label}
    </span>
  );
}

/** The leaves of a menu, those of its submenus included. */
function leaves(items: readonly MenuItem[]): MenuItem[] {
  return items.flatMap((item) => (item.items === undefined ? [item] : leaves(item.items)));
}

/**
 * The actions of a selection or a record on a phone, in a sheet rising from the
 * foot of the screen, in steps: choosing, among the frequent actions as big
 * buttons and the groups, each opening a step of its own where every action says
 * what it does; confirming; and the result. Back goes a step back. The steps of
 * confirming and of the result are given by the menu (`confirm`, `result`),
 * which knows the actions.
 */
export function ActionsSheet({
  open,
  onClose,
  names,
  heading,
  items,
  quick,
  confirm,
  result,
  onBackFromConfirm,
}: {
  open: boolean;
  onClose: () => void;
  /** The names of the objects acted on. */
  names: readonly string[];
  /** The name of the menu: "Actions". */
  heading: string;
  items: readonly MenuItem[];
  /** The entries offered as big buttons. */
  quick: readonly MenuItem[];
  /** The confirmation of the action chosen, when one is. */
  confirm: ReactNode;
  /** The result of the last action, when there is one. */
  result: ReactNode;
  onBackFromConfirm: () => void;
}) {
  const { t } = useTranslation();
  const [group, setGroup] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  // Each opening starts from the first step.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setGroup(null);
      setFilter("");
    }
  }

  const shown = names.slice(0, NAMES_SHOWN).join(", ");
  const more = names.length - NAMES_SHOWN;
  const targets = (
    <span className="block truncate text-data font-normal text-ink-muted">
      {names.length > 1 ? t("actionsMenu.mobile.targets", { count: names.length }) : ""}
      {shown}
      {more > 0 ? ` ${t("actionsMenu.more", { count: more })}` : ""}
    </span>
  );
  const opened = group === null ? undefined : items.find((item) => item.key === group);

  let title: string;
  let onBack: (() => void) | undefined;
  let body: ReactNode;
  if (result !== null) {
    title = heading;
    body = result;
  } else if (confirm !== null) {
    title = heading;
    onBack = onBackFromConfirm;
    body = confirm;
  } else if (opened?.items !== undefined) {
    title = opened.label;
    onBack = () => {
      setGroup(null);
    };
    body = <EntryList items={opened.items} />;
  } else {
    title = heading;
    const needle = normalizeSearch(filter);
    const found =
      needle === ""
        ? []
        : leaves(items).filter((item) =>
            [item.label, ...(item.keywords ?? []), item.description ?? ""].some((word) =>
              normalizeSearch(word).includes(needle),
            ),
          );
    body = (
      <div className="flex flex-col gap-3 p-3">
        {/* Not focused at the opening: the keyboard of the phone would hide the sheet. */}
        <input
          type="search"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
          }}
          placeholder={t("actionsMenu.filter")}
          aria-label={t("actionsMenu.filter")}
          className="h-10 w-full rounded-(--radius-control) border border-line bg-surface px-3"
        />
        {needle !== "" ? (
          found.length === 0 ? (
            <p className="text-ink-muted">{t("actionsMenu.noMatch")}</p>
          ) : (
            <EntryList items={found} />
          )
        ) : (
          <>
            {quick.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {quick.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    disabled={item.disabled}
                    onClick={item.onSelect}
                    className={`flex min-h-14 items-center justify-center gap-2 rounded-(--radius-panel) border px-2 font-medium disabled:opacity-50 ${
                      item.danger === true
                        ? "border-state-down text-state-down"
                        : "border-line text-ink"
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            <ul className="flex flex-col">
              {items.map((item) => (
                <li
                  key={item.key}
                  className={item.separatorBefore === true ? "mt-1 border-t border-line pt-1" : ""}
                >
                  <button
                    type="button"
                    disabled={item.disabled}
                    onClick={() => {
                      if (item.items !== undefined) setGroup(item.key);
                      else item.onSelect?.();
                    }}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-(--radius-control) px-2 text-left hover:bg-surface disabled:opacity-50 ${
                      item.danger === true ? "text-state-down" : ""
                    }`}
                  >
                    <span className="flex w-5 shrink-0 justify-center">{item.icon}</span>
                    <span className="min-w-0 flex-1">{item.label}</span>
                    {item.items !== undefined && (
                      <CaretRightIcon className="h-4 w-4 shrink-0 text-ink-muted" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      onBack={onBack}
      title={
        <span className="block min-w-0">
          {targets}
          <span className="block truncate">{title}</span>
        </span>
      }
    >
      {body}
    </BottomSheet>
  );
}

/** The actions of a group, or those found, each with what it does. */
function EntryList({ items }: { items: readonly MenuItem[] }) {
  return (
    <ul className="flex flex-col p-2">
      {items.map((item) => (
        <li
          key={item.key}
          className={item.separatorBefore === true ? "mt-1 border-t border-line pt-1" : ""}
        >
          <button
            type="button"
            disabled={item.disabled}
            onClick={item.onSelect}
            className={`flex min-h-12 w-full items-start gap-3 rounded-(--radius-control) px-2 py-2 text-left hover:bg-surface disabled:opacity-50 ${
              item.danger === true ? "text-state-down" : ""
            }`}
          >
            <span className="mt-0.5 flex w-5 shrink-0 justify-center">{item.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                {item.label}
                {(item.badges ?? []).map((badge) => (
                  <ImpactBadge key={badge.key} badge={badge} />
                ))}
              </span>
              {item.description !== undefined && (
                <span className="block text-data text-ink-muted">{item.description}</span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
