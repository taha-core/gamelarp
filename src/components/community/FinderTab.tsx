import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { GameArt } from "@/components/GameArt";
import { GamePicker } from "@/components/GamePicker";
import { PlayerLine } from "@/components/community/PlayerName";
import { PostMenu } from "@/components/community/PostTools";
import { Sheet } from "@/components/Sheet";
import { getGameBySlug } from "@/data/catalog";
import { PLATFORM_LABELS, modesOf, type Platform } from "@/data/facts";
import { useFailure, useSession } from "@/hooks/use-account";
import { usePeople, usePeopleAction } from "@/hooks/use-people";
import {
  PLAY_STYLES,
  communityApi,
  type FinderFilters,
  type Listing,
  type ListingInput,
  type PlayStyle,
} from "@/lib/community";
import { showDate, timeZone } from "@/lib/days";
import { notify } from "@/lib/notify";

const PLATFORMS = Object.entries(PLATFORM_LABELS) as [Platform, string][];
const STYLES = Object.entries(PLAY_STYLES) as [PlayStyle, string][];

/** People looking for people to play with. */
export default function FinderTab({
  filters,
  onFilter,
}: {
  filters: FinderFilters;
  onFilter: (changes: FinderFilters) => void;
}) {
  const [editing, setEditing] = useState<Listing | "new" | null>(null);
  const found = useInfiniteQuery({
    queryKey: ["finder", filters],
    queryFn: ({ pageParam }) => communityApi.listings(filters, pageParam || undefined),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    staleTime: 0,
  });
  const listings = found.data?.pages.flatMap((page) => page.items) ?? [];
  const game = filters.game ? getGameBySlug(filters.game) : undefined;
  const filtered = Boolean(filters.game || filters.platform || filters.language || filters.style);

  return (
    <div className="stack-s">
      <p className="lead">
        Say what you play and when. People answer with a friend request, so you never have to post
        an address or a handle. Only logged-in players see this page
      </p>
      <div className="btns">
        <button type="button" className="btn" onClick={() => setEditing("new")}>
          Look for players
        </button>
        <button
          type="button"
          className="btn ghost"
          aria-pressed={filters.mine ?? false}
          onClick={() => onFilter({ mine: filters.mine ? undefined : true })}
        >
          {filters.mine ? "Show everybody's" : "Show mine"}
        </button>
      </div>
      <div className="chips finder-filters">
        {game ? (
          <button type="button" className="chip" onClick={() => onFilter({ game: undefined })}>
            {game.title}
            <span className="n">Remove</span>
          </button>
        ) : (
          <GamePicker label="Any game" onPick={(g) => onFilter({ game: g.slug })} />
        )}
        <select
          aria-label="Platform"
          value={filters.platform ?? ""}
          onChange={(e) => onFilter({ platform: e.target.value || undefined })}
        >
          <option value="">Any platform</option>
          {PLATFORMS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Play style"
          value={filters.style ?? ""}
          onChange={(e) => onFilter({ style: e.target.value || undefined })}
        >
          <option value="">Any style</option>
          {STYLES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          key={filters.language ?? ""}
          aria-label="Language"
          placeholder="Any language"
          defaultValue={filters.language ?? ""}
          maxLength={30}
          onBlur={(e) => onFilter({ language: e.target.value.trim() || undefined })}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </div>
      {found.isPending && <div className="ghost-box" role="status" aria-label="Loading" />}
      {found.isError && (
        <div className="form-error" role="alert">
          <p>{found.error.message}</p>
          <button type="button" className="btn sm ghost" onClick={() => void found.refetch()}>
            Try again
          </button>
        </div>
      )}
      {found.isSuccess && listings.length === 0 && (
        <div className="empty small">
          <h2>{filters.mine ? "You haven't looked for anyone" : "Nobody is looking"}</h2>
          <p>
            {filtered
              ? "Nothing fits these filters. Remove one, or go first"
              : "Say what you want to play and somebody may answer"}
          </p>
        </div>
      )}
      <ul className="listings">
        {listings.map((listing) => (
          <ListingCard key={listing.id} listing={listing} onEdit={() => setEditing(listing)} />
        ))}
      </ul>
      {found.hasNextPage && (
        <button
          type="button"
          className="btn ghost fit-content"
          disabled={found.isFetchingNextPage}
          onClick={() => void found.fetchNextPage()}
        >
          Show more
        </button>
      )}
      {editing && (
        <ListingSheet
          listing={editing === "new" ? undefined : editing}
          game={filters.game}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ListingCard({ listing, onEdit }: { listing: Listing; onEdit: () => void }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const { user } = useSession();
  const people = usePeople().data;
  const [asking, setAsking] = useState(false);
  const game = getGameBySlug(listing.gameSlug);
  const name = listing.player.username;
  const has = (list: { player: { username: string } }[] | undefined) =>
    list?.some((p) => p.player.username === name) ?? false;
  const state = has(people?.friends)
    ? "You're friends already"
    : has(people?.sent)
      ? "You asked"
      : null;
  const close = async () => {
    try {
      await communityApi.closeListing(listing.id);
      await queryClient.invalidateQueries({ queryKey: ["finder"] });
      notify.success("Closed. Nobody sees it anymore");
    } catch (err) {
      fail(err);
    }
  };
  return (
    <li className={listing.open ? undefined : "closed"}>
      {game && <GameArt game={game} kind="cover" sizes="96px" />}
      <div className="stack-s">
        <header>
          <h3>{game?.title ?? listing.gameSlug}</h3>
          <PostMenu
            type="LISTING"
            target={String(listing.id)}
            what="listing"
            mine={listing.mine}
            player={listing.player}
          />
        </header>
        <p>
          {PLAY_STYLES[listing.playStyle]}, {listing.availability}
        </p>
        <p className="meta">
          <span>
            {PLATFORM_LABELS[listing.platform as Platform] ?? listing.platform}
            {listing.crossplay && ", or any with crossplay"}
          </span>
          <span>{listing.language}</span>
          <span>{listing.timezone.replaceAll("_", " ")}</span>
        </p>
        {listing.note && <p className="rev-body">{listing.note}</p>}
        <div className="listing-end">
          <PlayerLine player={listing.player}>
            {listing.open ? `Until ${showDate(listing.expiresAt)}` : "Closed"}
          </PlayerLine>
          {listing.mine ? (
            <div className="btns">
              <button type="button" className="btn sm ghost" onClick={onEdit}>
                {listing.open ? "Change" : "Open it again"}
              </button>
              {listing.open && (
                <button type="button" className="btn sm ghost" onClick={() => void close()}>
                  Close it
                </button>
              )}
            </div>
          ) : state ? (
            <p className="meta">{state}</p>
          ) : (
            user && (
              <button type="button" className="btn sm" onClick={() => setAsking(true)}>
                Ask to play
              </button>
            )
          )}
        </div>
      </div>
      {asking && (
        <AskSheet
          username={name}
          about={game?.title ?? listing.gameSlug}
          onClose={() => setAsking(false)}
        />
      )}
    </li>
  );
}

/** A friend request with a few words. */
export function AskSheet({
  username,
  about,
  onClose,
}: {
  username: string;
  about?: string;
  onClose: () => void;
}) {
  const { act, busy } = usePeopleAction();
  const [note, setNote] = useState(about ? `About ${about}: ` : "");
  return (
    <Sheet title={`Ask ${username}`} onClose={onClose}>
      {(close) => (
        <form
          className="form one"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void act(username, "request", note).then((done) => done && close());
          }}
        >
          <label className="fld">
            <span>A few words with your friend request</span>
            <textarea
              rows={3}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <small>
              Once they say yes, you see what they share with friends, and they see yours
            </small>
          </label>
          <div className="form-end">
            <button className="btn" type="submit" disabled={busy}>
              Send
            </button>
            <button className="btn ghost" type="button" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

function ListingSheet({
  listing,
  game,
  onClose,
}: {
  listing: Listing | undefined;
  game: string | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ListingInput>({
    gameSlug: listing?.gameSlug ?? game ?? "",
    platform: listing?.platform ?? "",
    crossplay: listing?.crossplay ?? false,
    language: listing?.language ?? "",
    timezone: listing?.timezone ?? timeZone(),
    availability: listing?.availability ?? "",
    playStyle: listing?.playStyle ?? "CASUAL",
    note: listing?.note ?? "",
    days: 7,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (changes: Partial<ListingInput>) => {
    setForm({ ...form, ...changes });
    setError(null);
  };
  const picked = getGameBySlug(form.gameSlug);
  const alone = picked && modesOf(picked).every((mode) => mode === "solo");
  return (
    <Sheet
      title={listing ? "Change your listing" : "Look for players"}
      className="wide"
      onClose={onClose}
    >
      {(close) => (
        <form
          className="form"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setBusy(true);
            communityApi.saveListing(form, listing?.id).then(
              () => {
                void queryClient.invalidateQueries({ queryKey: ["finder"] });
                notify.success("People can find you now");
                close();
              },
              (err: unknown) => {
                setError(err instanceof Error ? err.message : "Could not save it.");
                setBusy(false);
              },
            );
          }}
        >
          <div className="fld wide">
            <span>Which game</span>
            {picked ? (
              <button
                type="button"
                className="chip fit-content"
                onClick={() => set({ gameSlug: "" })}
              >
                {picked.title}
                <span className="n">Change</span>
              </button>
            ) : (
              <GamePicker label="Start typing a title" onPick={(g) => set({ gameSlug: g.slug })} />
            )}
            {alone && <small>As far as we know, this one is for one player only</small>}
          </div>
          <label className="fld">
            <span>Platform</span>
            <select value={form.platform} onChange={(e) => set({ platform: e.target.value })}>
              <option value="">Pick one</option>
              {PLATFORMS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="fld">
            <span>How you like to play</span>
            <select
              value={form.playStyle}
              onChange={(e) => set({ playStyle: e.target.value as PlayStyle })}
            >
              {STYLES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="chk wide">
            <input
              type="checkbox"
              checked={form.crossplay}
              onChange={(e) => set({ crossplay: e.target.checked })}
            />
            <span>Players on other platforms are welcome too</span>
          </label>
          <label className="fld">
            <span>Language</span>
            <input
              maxLength={30}
              placeholder="Urdu, English"
              value={form.language}
              onChange={(e) => set({ language: e.target.value })}
            />
          </label>
          <label className="fld">
            <span>When you play</span>
            <input
              maxLength={100}
              placeholder="Weekday evenings after 8"
              value={form.availability}
              onChange={(e) => set({ availability: e.target.value })}
            />
          </label>
          <label className="fld">
            <span>Your time zone</span>
            <select value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
              {[...new Set([form.timezone, ...Intl.supportedValuesOf("timeZone")])].map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="fld">
            <span>Keep it up for</span>
            <select value={form.days} onChange={(e) => set({ days: Number(e.target.value) })}>
              <option value={3}>3 days</option>
              <option value={7}>A week</option>
              <option value={14}>Two weeks</option>
              <option value={30}>30 days</option>
            </select>
          </label>
          <label className="fld wide">
            <span>Anything else</span>
            <textarea
              rows={3}
              maxLength={500}
              value={form.note}
              onChange={(e) => set({ note: e.target.value })}
            />
            <small>Keep phone numbers, handles and addresses out of it</small>
          </label>
          {error && (
            <div className="form-error wide" role="alert">
              {error}
            </div>
          )}
          <div className="wide form-end">
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
              {listing ? "Save" : "Put it up"}
            </button>
            <button className="btn ghost" type="button" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
