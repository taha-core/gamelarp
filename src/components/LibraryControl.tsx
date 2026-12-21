import { Link } from "@tanstack/react-router";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLibraryActions, useLibraryEntry, useSession } from "@/hooks/use-account";
import { LIBRARY_STATUSES, STATUS_INFO, type LibraryStatus } from "@/lib/library";
import { notify } from "@/lib/notify";

/**
 * The library menu for one game: add it with a status, change the status, or remove it. Visitors
 * get a login link that comes back to the game. `compact` is the round button on game cards.
 */
export function LibraryControl({
  gameSlug,
  title,
  compact = false,
  onSaved,
}: {
  gameSlug: string;
  title: string;
  compact?: boolean;
  onSaved?: (status: LibraryStatus) => void;
}) {
  const { user, ready } = useSession();
  const entry = useLibraryEntry(gameSlug);
  const actions = useLibraryActions();
  const [busy, setBusy] = useState(false);
  const className = compact ? "libctl compact" : "btn ghost libctl";

  if (!user) {
    return (
      <Link
        className={className}
        to="/login"
        search={{ next: `/games/${gameSlug}` }}
        aria-label={compact ? `Log in to track ${title}` : undefined}
        // Holds its place until the server says who is logged in.
        style={ready ? undefined : { visibility: "hidden" }}
      >
        <Plus aria-hidden="true" />
        {!compact && "Log in to track it"}
      </Link>
    );
  }

  async function save(status: LibraryStatus) {
    if (status === entry?.status) return;
    setBusy(true);
    const saved = entry
      ? await actions.update(gameSlug, { status })
      : await actions.add({ gameSlug, status });
    setBusy(false);
    if (!saved) return;
    onSaved?.(status);
    notify.saved(gameSlug, entry ? "Moved" : "Added to your library", STATUS_INFO[status].label);
  }

  async function remove() {
    if (!entry) return;
    setBusy(true);
    const removed = await actions.remove(gameSlug);
    setBusy(false);
    if (!removed) return;
    const { status, hoursPlayed, notes } = entry;
    notify.action(`Removed ${title}`, "Undo", () => {
      void actions.add({ gameSlug, status, hoursPlayed, notes });
    });
  }

  const info = entry ? STATUS_INFO[entry.status] : null;
  const Icon = info?.icon ?? Plus;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className={`${className}${info ? ` has ${info.className}` : ""}`}
        disabled={busy}
        aria-busy={busy}
        aria-label={
          info ? `${title} is in your library: ${info.label}. Change` : `Add ${title} to my library`
        }
      >
        <Icon key={entry?.status ?? "add"} className="libctl-icon" aria-hidden="true" />
        {!compact && (
          <>
            {info?.label ?? "Add to library"}
            <ChevronDown className="chev" aria-hidden="true" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="menu" align="end" sideOffset={8}>
        <DropdownMenuRadioGroup
          value={entry?.status ?? ""}
          onValueChange={(value) => void save(value as LibraryStatus)}
        >
          {LIBRARY_STATUSES.map((status) => {
            const { icon: StatusIcon, label, className: tone } = STATUS_INFO[status];
            return (
              <DropdownMenuRadioItem key={status} value={status} className={`menu-item ${tone}`}>
                <StatusIcon aria-hidden="true" />
                {label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        {entry && (
          <>
            <DropdownMenuSeparator className="menu-line" />
            <DropdownMenuItem className="menu-item" onSelect={() => void remove()}>
              <Trash2 aria-hidden="true" />
              Remove
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
