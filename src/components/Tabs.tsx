import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Links between the views of one page, as a row with a line under the current one. */
export function Tabs({ label, children }: { label: string; children: ReactNode }) {
  const row = useRef<HTMLElement>(null);
  const shown = useRef("");

  // On a phone the row scrolls sideways, and the current one could be out of sight. Again when a
  // count arrives and makes the row longer, but not after each render: the player may be scrolling.
  useLayoutEffect(() => {
    const current = row.current?.querySelector<HTMLAnchorElement>("[aria-current]");
    if (!row.current || !current) return;
    const state = `${current.href} ${row.current.scrollWidth}`;
    if (state === shown.current) return;
    shown.current = state;
    const [tab, all] = [current.getBoundingClientRect(), row.current.getBoundingClientRect()];
    row.current.scrollLeft += tab.left - all.left - (all.width - tab.width) / 2;
  });

  return (
    <nav className="tabs" aria-label={label} ref={row}>
      {children}
    </nav>
  );
}

/** One of them. The first view of a page has no name in the address. */
export function ViewLink<View extends string>({
  to,
  view,
  now,
  label,
  count = 0,
}: {
  to: "/community" | "/my-library" | "/account" | "/admin";
  view?: View;
  now: View | undefined;
  label: string;
  count?: number | undefined;
}) {
  return (
    <Link
      to={to}
      search={(view ? { view } : {}) as Record<string, never>}
      // Only `now` says which one is current; the router would also mark the page's plain address.
      activeOptions={{ exact: true, includeSearch: true }}
      aria-current={view === now ? "page" : undefined}
    >
      {label}
      {count > 0 && <span className="n">{count}</span>}
    </Link>
  );
}
