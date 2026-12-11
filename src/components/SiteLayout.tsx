import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { GENRES } from "@/data/catalog";
import { useLogout, useSession } from "@/hooks/use-account";

export function SiteLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const isLibrary = pathname === "/library" || pathname.startsWith("/games/");
  const isCategories = pathname === "/categories" || pathname.startsWith("/genres/");

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="blobs" aria-hidden="true" />
      <header className="nav">
        <div className="wrap">
          <Link className="logo" to="/">
            GAME<b>LARP</b>
          </Link>
          <button
            type="button"
            className="burger"
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span />
          </button>
          <ul className={`links${menuOpen ? " open" : ""}`}>
            <li>
              <Link to="/" className={pathname === "/" ? "on" : undefined}>
                Home
              </Link>
            </li>
            <li>
              <Link
                to="/library"
                search={{ genre: "all", pain: "all", sort: "featured" }}
                className={isLibrary ? "on" : undefined}
              >
                Library
              </Link>
            </li>
            <li>
              <Link to="/categories" className={isCategories ? "on" : undefined}>
                Categories
              </Link>
              <ul className="dropdown">
                {GENRES.map((genre) => (
                  <li key={genre.slug}>
                    <Link to="/genres/$genre" params={{ genre: genre.slug }}>
                      {genre.emoji} {genre.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
            <li>
              <Link
                to="/review"
                search={{ game: undefined }}
                className={pathname === "/review" ? "on" : undefined}
              >
                Review
              </Link>
            </li>
            <li>
              <Link to="/about" className={pathname === "/about" ? "on" : undefined}>
                About
              </Link>
            </li>
            <li>
              <Link to="/contact" className={pathname === "/contact" ? "on" : undefined}>
                Contact
              </Link>
            </li>
            <AccountItem pathname={pathname} />
          </ul>
        </div>
      </header>

      <main id="main">{children}</main>

      <footer className="gl-footer">
        <div className="wrap foot">
          <div>
            <Link className="logo" to="/">
              GAME<b>LARP</b>
            </Link>
            <p className="muted" style={{ marginTop: 10 }}>
              60 games. Zero skill issues (okay, some). Your next larp is one click away.
            </p>
          </div>
          <div>
            <h4>Explore</h4>
            <ul>
              <li>
                <Link to="/">Home</Link>
              </li>
              <li>
                <Link to="/library" search={{ genre: "all", pain: "all", sort: "featured" }}>
                  Library
                </Link>
              </li>
              <li>
                <Link to="/categories">Categories</Link>
              </li>
              <li>
                <Link to="/review" search={{ game: undefined }}>
                  Review
                </Link>
              </li>
              <li>
                <Link to="/about">About</Link>
              </li>
              <li>
                <Link to="/contact">Contact</Link>
              </li>
            </ul>
          </div>
          <div>
            <h4>Genres</h4>
            <ul>
              {GENRES.map((genre) => (
                <li key={genre.slug}>
                  <Link to="/genres/$genre" params={{ genre: genre.slug }}>
                    {genre.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="wrap copy">
          © 2026 GameLarp · Game titles and artwork belong to their respective owners.
        </p>
      </footer>
    </>
  );
}

/** "Log in" for visitors; the player's name with a small menu once logged in. */
function AccountItem({ pathname }: { pathname: string }) {
  const { user, ready } = useSession();
  const logout = useLogout();

  if (!user) {
    const next = pathname === "/" || pathname === "/login" ? undefined : pathname;
    return (
      // Hidden (but holding its space) until the server says who is logged in.
      <li className="gl-reg" style={ready ? undefined : { visibility: "hidden" }}>
        <Link to="/login" search={{ next }} className={pathname === "/login" ? "on" : undefined}>
          Log in
        </Link>
      </li>
    );
  }
  return (
    <li className="gl-user">
      <Link to="/my-library" className={pathname === "/my-library" ? "on" : undefined}>
        <span className="gl-avatar" aria-hidden="true">
          {user.username.charAt(0)}
        </span>
        {user.username}
      </Link>
      <ul className="dropdown">
        <li>
          <Link to="/my-library">📚 My Library</Link>
        </li>
        <li>
          <button type="button" onClick={() => void logout()}>
            ↩ Log out
          </button>
        </li>
      </ul>
    </li>
  );
}
