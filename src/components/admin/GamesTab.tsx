import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, Plus, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Segmented } from "@/components/Segmented";
import { Loaded } from "@/components/admin/Loaded";
import { plain } from "@/data/catalog";
import { gamesQueryOptions, type ListedGame } from "@/lib/admin";
import { API_ORIGIN } from "@/lib/mode";

type Show = "all" | "waiting" | "drafts" | "archived";

const FITS: Record<Show, (game: ListedGame) => boolean> = {
  all: () => true,
  waiting: (game) => game.unpublishedChanges && game.state === "PUBLISHED",
  drafts: (game) => game.state === "DRAFT",
  archived: (game) => game.state === "ARCHIVED",
};

export default function GamesTab() {
  const games = useQuery(gamesQueryOptions);
  const [text, setText] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [count, setCount] = useState(60);
  const q = plain(useDeferredValue(text));
  return (
    <Loaded query={games}>
      {(all) => {
        const found = all.filter(
          (game) => FITS[show](game) && (plain(game.title).includes(q) || game.slug.includes(q)),
        );
        return (
          <div className="stack-s">
            <div className="btns">
              <Link className="btn" to="/admin" search={{ view: "games", game: "new" }}>
                <Plus aria-hidden="true" />
                Add a game
              </Link>
              <a className="btn ghost" href={`${API_ORIGIN}/api/admin/catalog-export`} download>
                <Download aria-hidden="true" />
                Download for the next build
              </a>
            </div>
            <p className="lead">
              Players see a change once you publish it. The download holds everything published and
              its pictures, to unpack over the project before you build the preview site
            </p>
            <label className="field-icon find-people">
              <Search aria-hidden="true" />
              <input
                type="search"
                aria-label="Find a game by title"
                placeholder="Find a game by title"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <Segmented
              label="Which games"
              options={[
                { value: "all", label: "All", count: all.length },
                {
                  value: "waiting",
                  label: "Unpublished changes",
                  count: all.filter(FITS.waiting).length,
                },
                { value: "drafts", label: "Drafts", count: all.filter(FITS.drafts).length },
                { value: "archived", label: "Archived", count: all.filter(FITS.archived).length },
              ]}
              value={show}
              onChange={setShow}
            />
            {found.length === 0 && (
              <div className="empty small">
                <h2>No game fits that</h2>
              </div>
            )}
            <ul className="admin-games">
              {found.slice(0, count).map((game) => (
                <li key={game.slug}>
                  <Link to="/admin" search={{ view: "games", game: game.slug }}>
                    {game.title}
                  </Link>
                  <span className="meta">
                    {game.state === "DRAFT"
                      ? "Draft"
                      : game.state === "ARCHIVED"
                        ? "Archived"
                        : game.unpublishedChanges && "Unpublished changes"}
                  </span>
                </li>
              ))}
            </ul>
            {found.length > count && (
              <button
                type="button"
                className="btn ghost fit-content"
                onClick={() => setCount(count + 120)}
              >
                Show more of the {found.length}
              </button>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}
