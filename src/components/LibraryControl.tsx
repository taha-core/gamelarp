import { Link } from "@tanstack/react-router";
import { ChevronDown, Gift, Heart, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useLibraryActions,
  useLibraryEntry,
  useMark,
  useSession,
  useShelfChange,
} from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { openGameDialog } from "@/lib/game-dialog";
import {
  CHOICE_INFO,
  choiceOf,
  choicesFor,
  type LibraryChoice,
  type LibraryStatus,
} from "@/lib/library";
import { PREVIEW } from "@/lib/mode";
import { notify } from "@/lib/notify";
import { shelfApi } from "@/lib/shelf";

/**
 * The library menu for one game: add it with a status, change the status, mark it, or remove it.
 * Visitors get a login link that comes back to the game. `compact` is the round button on cards.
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
  const mark = useMark(gameSlug);
  const more = useFeature("library");
  const actions = useLibraryActions();
  const changeShelf = useShelfChange();
  const [busy, setBusy] = useState(false);
  const className = compact ? "libctl compact" : "btn ghost libctl";

  if (!user) {
    // The preview has no accounts, so its cards don't offer one; the game page says why.
    if (PREVIEW && compact) return null;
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

  const current = entry && choiceOf(entry);

  async function save(choice: LibraryChoice) {
    if (choice === current || busy) return;
    setBusy(true);
    const saved = await actions.choose(gameSlug, choice, entry !== undefined);
    setBusy(false);
    if (!saved) return;
    onSaved?.(saved.status);
    notify.saved(gameSlug, entry ? "Moved" : "Added to your library", CHOICE_INFO[choice].label);
  }

  async function setMark(change: { favourite?: boolean; wishlist?: boolean }) {
    setBusy(true);
    const saved = await changeShelf(shelfApi.mark(gameSlug, change));
    setBusy(false);
    if (!saved) return;
    const name = change.wishlist === undefined ? "Favourites" : "Wishlist";
    const added = change.favourite ?? change.wishlist;
    notify.saved(gameSlug, added ? "Added to" : "Taken off", name);
  }

  async function remove() {
    if (!entry || busy) return;
    setBusy(true);
    const removed = await actions.remove(gameSlug);
    setBusy(false);
    if (!removed) return;
    notify.action(`Removed ${title}`, "Undo", () => {
      void actions.restore(gameSlug).then((back) => {
        if (back) notify.saved(gameSlug, "Back in your library", CHOICE_INFO[choiceOf(back)].label);
      });
    });
  }

  const info = current ? CHOICE_INFO[current] : null;
  const Icon = info?.icon ?? (mark.wishlist ? Gift : mark.favourite ? Heart : Plus);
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
        <Icon key={current ?? "add"} className="libctl-icon" aria-hidden="true" />
        {!compact && (
          <>
            {info?.label ?? "Add to library"}
            <ChevronDown className="chev" aria-hidden="true" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="menu" align="end" sideOffset={8}>
        <DropdownMenuRadioGroup
          value={current ?? ""}
          onValueChange={(value) => void save(value as LibraryChoice)}
        >
          {choicesFor(entry, more).map((choice) => {
            const { icon: StatusIcon, label, className: tone } = CHOICE_INFO[choice];
            return (
              <DropdownMenuRadioItem key={choice} value={choice} className={`menu-item ${tone}`}>
                <StatusIcon aria-hidden="true" />
                {label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        {(more || entry) && <DropdownMenuSeparator className="menu-line" />}
        {more && (
          <>
            <DropdownMenuCheckboxItem
              className="menu-item"
              checked={mark.favourite}
              onCheckedChange={(favourite) => void setMark({ favourite })}
            >
              <Heart aria-hidden="true" />
              Favourite
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              className="menu-item"
              checked={mark.wishlist}
              onCheckedChange={(wishlist) => void setMark({ wishlist })}
            >
              <Gift aria-hidden="true" />
              Wishlist
            </DropdownMenuCheckboxItem>
            <DropdownMenuItem className="menu-item" onSelect={() => openGameDialog(gameSlug)}>
              <Pencil aria-hidden="true" />
              Hours, notes and tags
            </DropdownMenuItem>
          </>
        )}
        {entry && (
          <DropdownMenuItem className="menu-item" onSelect={() => void remove()}>
            <Trash2 aria-hidden="true" />
            Remove
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
