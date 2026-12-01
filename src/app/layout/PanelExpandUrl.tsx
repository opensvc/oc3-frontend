import { useEffect } from "react";
import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { usePanelsExpanded } from "@/components/ui/slide-over-expand";

/**
 * Writes in the address whether the side panels are spread over the window
 * (`full=1`), so that a reload, a link shared and a new tab open them so. The
 * panels say it (`slide-over-expand.ts`), from the button of their header; the
 * address follows, without a step in the history. A link that drops `full` while
 * the panels are spread gets it back. The views reading their address as a list
 * do (`ListSearch.full`) keep the key through their own navigations; another view
 * has it written once, which is enough for a reload.
 */
export function PanelExpandUrl() {
  const expanded = usePanelsExpanded();
  const navigate = useNavigate();
  const href = useLocation({ select: (location) => location.href });
  const full = useSearch({ strict: false, select: (search) => (search as { full?: number }).full });
  useEffect(() => {
    if ((full === 1) === expanded) return;
    void navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => ({
        ...previous,
        full: expanded ? 1 : undefined,
      }),
      replace: true,
    } as never);
    // `href`: a navigation that dropped `full` is given it back.
  }, [expanded, full, href, navigate]);
  return null;
}
