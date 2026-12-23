import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, GripVertical, Link2, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { GameArt } from "@/components/GameArt";
import { NewName } from "@/components/library/GameDialog";
import { Sheet } from "@/components/Sheet";
import { resolveGames } from "@/data/catalog";
import { useBulk, useShelf, useShelfChange } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { notify } from "@/lib/notify";
import { VISIBILITY, shelfApi, type Collection, type Tag, type Visibility } from "@/lib/shelf";
import { useFlip } from "@/motion/use-flip";

export default function CollectionsTab({ open }: { open: number | undefined }) {
  const { collections, tags } = useShelf();
  const change = useShelfChange();
  const current = collections.find((c) => c.id === open);
  if (current) return <CollectionView key={current.id} collection={current} />;

  return (
    <div className="stack">
      <section className="stack-s" aria-labelledby="collections-title">
        <h2 id="collections-title" className="quiet-head">
          Collections
        </h2>
        {collections.length === 0 && (
          <p className="lead">
            A collection is a list with a name and an order you choose, like “Couch co-op” or
            “Autumn horror”. A game can be in as many as you like
          </p>
        )}
        <ul className="col-list">
          {collections.map((c) => (
            <li key={c.id}>
              <Link to="/my-library" search={{ view: "collections", collection: c.id }}>
                <CoverFan collection={c} />
                <strong>{c.name}</strong>
                <span className="meta">
                  <span>{c.games.length === 1 ? "1 game" : `${c.games.length} games`}</span>
                  <span>{VISIBILITY.find((v) => v.value === c.visibility)?.label}</span>
                  {c.shareToken && <span>Shared by link</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <NewName
          label="New collection"
          max={60}
          onCreate={(name) => change(shelfApi.createCollection({ name }))}
        />
      </section>
      <section className="stack-s" aria-labelledby="tags-title">
        <h2 id="tags-title" className="quiet-head">
          Tags
        </h2>
        {tags.length === 0 && (
          <p className="lead">Short words you put on games to find them again. Only you see them</p>
        )}
        <ul className="tag-list">
          {tags.map((tag) => (
            <TagRow key={tag.id} tag={tag} others={tags.filter((t) => t.id !== tag.id)} />
          ))}
        </ul>
        <NewName label="New tag" max={30} onCreate={(name) => change(shelfApi.createTag(name))} />
      </section>
    </div>
  );
}

/** The chosen cover first, then the next two games. */
export function CoverFan({ collection }: { collection: Pick<Collection, "coverSlug" | "games"> }) {
  const slugs = [...new Set([collection.coverSlug ?? "", ...collection.games])];
  const games = resolveGames(slugs).slice(0, 3);
  return (
    <span className="fan" aria-hidden="true">
      {games.map((game) => (
        <GameArt key={game.slug} game={game} kind="cover" sizes="120px" />
      ))}
    </span>
  );
}

function TagRow({ tag, others }: { tag: Tag; others: Tag[] }) {
  const change = useShelfChange();
  const [name, setName] = useState(tag.name);
  const rename = () => {
    if (name.trim() && name.trim() !== tag.name) {
      void change(shelfApi.renameTag(tag.id, name)).then((shelf) => !shelf && setName(tag.name));
    } else setName(tag.name);
  };
  return (
    <li>
      <input
        aria-label={`Name of the tag ${tag.name}`}
        value={name}
        maxLength={30}
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <Link to="/my-library" search={{ tag: tag.id }}>
        {tag.games.length === 1 ? "1 game" : `${tag.games.length} games`}
      </Link>
      {others.length > 0 && (
        <select
          aria-label={`Merge ${tag.name} into another tag`}
          value=""
          onChange={(e) => {
            const into = others.find((t) => t.id === Number(e.target.value));
            if (!into) return;
            void change(shelfApi.mergeTag(tag.id, into.id)).then(
              (shelf) => shelf && notify.success(`${tag.name} is now part of ${into.name}`),
            );
          }}
        >
          <option value="">Merge into</option>
          {others.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        className="icon-btn sm"
        aria-label={`Delete the tag ${tag.name}. The games stay`}
        onClick={() =>
          void change(shelfApi.deleteTag(tag.id)).then(
            (shelf) =>
              shelf && notify.success(`Deleted the tag ${tag.name}. The games are still here`),
          )
        }
      >
        <Trash2 aria-hidden="true" />
      </button>
    </li>
  );
}

function CollectionView({ collection }: { collection: Collection }) {
  const change = useShelfChange();
  const { bulk } = useBulk();
  const social = useFeature("community");
  const [name, setName] = useState(collection.name);
  const [description, setDescription] = useState(collection.description ?? "");
  const [deleting, setDeleting] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  // The new order shows at once and falls back to the server's if saving fails.
  const [draft, setDraft] = useState<string[] | null>(null);
  const order = draft ?? collection.games;
  const games = resolveGames(order);
  const list = useRef<HTMLOListElement>(null);
  const beforeChange = useFlip(list, order.join());

  const save = (patch: Parameters<typeof shelfApi.updateCollection>[1]) =>
    change(shelfApi.updateCollection(collection.id, patch));

  async function reorder(next: string[]) {
    beforeChange();
    setDraft(next);
    await change(shelfApi.orderCollection(collection.id, next));
    setDraft(null);
  }
  function move(slug: string, to: number) {
    const next = order.filter((s) => s !== slug);
    next.splice(Math.max(0, Math.min(to, next.length)), 0, slug);
    if (next.join() !== order.join()) void reorder(next);
  }
  const link = collection.shareToken
    ? `${window.location.origin}/shared/${collection.shareToken}`
    : null;

  return (
    <div className="stack">
      <div className="stack-s">
        <Link
          className="btn sm ghost fit-content"
          to="/my-library"
          search={{ view: "collections" }}
        >
          All collections
        </Link>
        <div className="form">
          <label className="fld wide">
            <span>Name</span>
            <input
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                if (name.trim() && name.trim() !== collection.name) void save({ name });
                else setName(collection.name);
              }}
            />
          </label>
          <label className="fld wide">
            <span>Description</span>
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() =>
                description !== (collection.description ?? "") && void save({ description })
              }
            />
          </label>
          <label className="fld">
            <span>Cover</span>
            <select
              value={collection.coverSlug ?? ""}
              onChange={(e) => void save({ coverSlug: e.target.value })}
            >
              <option value="">First game</option>
              {games.map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>
          {social && (
            <label className="fld">
              <span>Who can see it</span>
              <select
                value={collection.visibility}
                onChange={(e) => void save({ visibility: e.target.value as Visibility })}
              >
                {VISIBILITY.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {social && (
          <div className="share-line">
            {link ? (
              <>
                <input
                  readOnly
                  aria-label="Share link"
                  value={link}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() =>
                    void navigator.clipboard.writeText(link).then(
                      () => notify.success("Link copied"),
                      () => notify.error("Copying is blocked here. Select the link instead"),
                    )
                  }
                >
                  Copy link
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  onClick={() => void change(shelfApi.shareCollection(collection.id, false))}
                >
                  Stop sharing
                </button>
                <p className="meta wide">Anyone with the link can see this list until you stop</p>
              </>
            ) : (
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => void change(shelfApi.shareCollection(collection.id, true))}
              >
                <Link2 aria-hidden="true" />
                Make a share link
              </button>
            )}
          </div>
        )}
      </div>
      {games.length === 0 ? (
        <div className="empty small">
          <h3>No games in here yet</h3>
          <p>Open a game&apos;s menu, pick “Hours, notes and tags” and tap this collection</p>
        </div>
      ) : (
        <ol className="order" ref={list}>
          {games.map((game, i) => (
            <li
              key={game.slug}
              className={dragged === game.slug ? "dragged" : undefined}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setDragged(game.slug);
              }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(e) => dragged && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged) move(dragged, i);
                setDragged(null);
              }}
            >
              <GripVertical className="grip" aria-hidden="true" />
              <span className="n">{i + 1}</span>
              <GameArt game={game} kind="cover" sizes="48px" />
              <Link to="/games/$slug" params={{ slug: game.slug }}>
                {game.title}
              </Link>
              <button
                type="button"
                className="icon-btn sm"
                aria-label={`Move ${game.title} up`}
                disabled={i === 0}
                onClick={() => move(game.slug, i - 1)}
              >
                <ArrowUp aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn sm"
                aria-label={`Move ${game.title} down`}
                disabled={i === games.length - 1}
                onClick={() => move(game.slug, i + 1)}
              >
                <ArrowDown aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn sm"
                aria-label={`Take ${game.title} out of ${collection.name}`}
                onClick={() =>
                  void bulk([game.slug], "UNCOLLECT", String(collection.id)).then(
                    (result) =>
                      result?.done.length &&
                      notify.action(`Took out ${game.title}`, "Undo", () => {
                        void bulk([game.slug], "COLLECT", String(collection.id)).then(() =>
                          change(shelfApi.orderCollection(collection.id, order)),
                        );
                      }),
                  )
                }
              >
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      )}
      <button type="button" className="btn sm ghost fit-content" onClick={() => setDeleting(true)}>
        <Trash2 aria-hidden="true" />
        Delete this collection
      </button>
      {deleting && (
        <Sheet title={`Delete “${collection.name}”?`} onClose={() => setDeleting(false)}>
          {(close) => (
            <>
              <p>
                The list goes away, and its share link stops working. The {games.length} games in it
                keep their status, hours and notes.
              </p>
              <div className="form-end">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    close();
                    void change(shelfApi.deleteCollection(collection.id));
                  }}
                >
                  Delete the collection
                </button>
                <button type="button" className="btn ghost" onClick={close}>
                  Keep it
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
