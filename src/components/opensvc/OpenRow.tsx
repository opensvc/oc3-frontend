import type { ReactNode } from "react";

/**
 * A row of a simple table of records, as the rows of the lists: a click, or Enter or
 * Space when focused, opens its panel; a link, a button or a field in a cell
 * keeps its own action. The row open is marked.
 */
export function OpenRow({
  selected,
  onOpen,
  children,
}: {
  selected: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <tr
      tabIndex={0}
      aria-haspopup="dialog"
      aria-current={selected ? "true" : undefined}
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest("a, button, input, select, label") !== null
        )
          return;
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen();
      }}
      className={`h-(--row-height) cursor-pointer border-b border-line align-top last:border-b-0 hover:bg-surface-sunken focus-visible:bg-surface-sunken focus-visible:outline-none ${
        selected ? "bg-accent-soft" : ""
      }`}
    >
      {children}
    </tr>
  );
}
