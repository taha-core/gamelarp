import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, LogOut, Menu, Moon, Search, Sun, X } from "lucide-react";
import {
  Suspense,
  lazy,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { GAMES, GENRES } from "@/data/catalog";
import { useLogout, useSession } from "@/hooks/use-account";
import { currentTheme, saveTheme, type Theme } from "@/lib/theme";
import { gsap, useMotion } from "@/motion/core";
import { finePointer, keepMotionOff, motionOn, offBySystem, setMotion } from "@/motion/prefs";

const SearchOverlay = lazy(() =>
  import("@/components/SearchOverlay").then((m) => ({ default: m.SearchOverlay })),
);

const ALL_GAMES = { genre: "all", pain: "all", sort: "featured" } as const;

export function SiteLayout({ children }: { children: ReactNode }) {
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest("input, textarea, select");
      const slash = e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!slash && !(e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <SiteHeader onSearch={() => setSearching(true)} />
      <main id="main">{children}</main>
      <SiteFooter />
      {searching && (
        <Suspense fallback={null}>
          <SearchOverlay onClose={() => setSearching(false)} />
        </Suspense>
      )}
      <MotionNotice />
    </>
  );
}

/** Which nav item a path belongs to, for the moving underline. */
function sectionOf(pathname: string): string {
  if (pathname.startsWith("/games/")) return "/library";
  if (pathname.startsWith("/genres/")) return "/categories";
  return pathname;
}

const CURRENT = 'li[data-current="true"]';

/** Slides the header's underline to a link: the hovered or focused one, else the current page. */
function underline(ul: HTMLElement | null, target: string) {
  const link = ul?.querySelector<HTMLElement>(target);
  ul?.style.setProperty("--at", `${link?.offsetLeft ?? 0}px`);
  ul?.style.setProperty("--w", String(link?.offsetWidth ?? 0));
}

function SiteHeader({ onSearch }: { onSearch: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const section = sectionOf(pathname);
  const { user, ready } = useSession();
  const logout = useLogout();
  const header = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState(currentTheme);
  const otherTheme = theme === "light" ? "dark" : "light";
  const switchTheme = () => {
    saveTheme(otherTheme);
    setTheme(otherTheme);
  };

  useEffect(() => setMenuOpen(false), [pathname]);

  // Out of the way while reading down, back as soon as the visitor scrolls up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      header.current?.classList.toggle("away", y > last && y > 160);
      header.current?.classList.toggle("solid", y > 24);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    const rest = () => underline(list.current, CURRENT);
    rest();
    void document.fonts?.ready.then(rest);
  }, [section, user]);

  const next = pathname === "/" || pathname === "/login" ? undefined : pathname;
  return (
    <header className="nav" ref={header}>
      <Link className="wordmark" to="/" aria-label="GameLarp, home">
        GameLarp
      </Link>
      <nav aria-label="Main">
        <ul
          className="nav-links"
          ref={list}
          onPointerOver={(e) => underline(e.currentTarget, ":scope > li:hover")}
          onPointerLeave={(e) => underline(e.currentTarget, CURRENT)}
          onFocus={(e) => underline(e.currentTarget, ":scope > li:focus-within")}
          onBlur={(e) => underline(e.currentTarget, CURRENT)}
        >
          <li data-current={section === "/library"}>
            <Link to="/library" search={ALL_GAMES}>
              Library
            </Link>
          </li>
          <li className="has-sub" data-current={section === "/categories"}>
            <Link to="/categories">
              Categories
              <ChevronDown aria-hidden="true" />
            </Link>
            <ul className="sub">
              {GENRES.map((genre) => (
                <li key={genre.slug}>
                  <Link to="/genres/$genre" params={{ genre: genre.slug }}>
                    {genre.name}
                    <span>{genre.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
          <li data-current={section === "/review"}>
            <Link to="/review" search={{ game: undefined }}>
              Review
            </Link>
          </li>
          <li data-current={section === "/about"}>
            <Link to="/about">About</Link>
          </li>
          <li data-current={section === "/contact"}>
            <Link to="/contact">Contact</Link>
          </li>
        </ul>
      </nav>
      <div className="nav-side">
        <button type="button" className="nav-search" onClick={onSearch}>
          <Search aria-hidden="true" />
          <span>Search</span>
          <kbd aria-hidden="true">/</kbd>
        </button>
        <button
          type="button"
          className="nav-theme"
          aria-label={`Switch to ${otherTheme} mode`}
          onClick={switchTheme}
        >
          <ThemeIcon theme={otherTheme} />
        </button>
        {user ? (
          <div className="nav-user has-sub">
            <Link to="/my-library" className="btn sm ghost">
              {user.username}
            </Link>
            <ul className="sub end">
              <li>
                <Link to="/my-library">My library</Link>
              </li>
              <li>
                <button type="button" onClick={() => void logout()}>
                  Log out
                  <LogOut aria-hidden="true" />
                </button>
              </li>
            </ul>
          </div>
        ) : (
          <Link
            className="btn sm nav-login"
            to="/login"
            search={{ next }}
            // Holds its place until the server says who is logged in.
            style={ready ? undefined : { visibility: "hidden" }}
          >
            Log in
          </Link>
        )}
        <button
          type="button"
          className="burger"
          aria-label="Open menu"
          aria-haspopup="dialog"
          onClick={() => setMenuOpen(true)}
        >
          <Menu aria-hidden="true" />
        </button>
      </div>
      {menuOpen && (
        <MobileMenu
          onClose={() => setMenuOpen(false)}
          onLogout={logout}
          otherTheme={otherTheme}
          onSwitchTheme={switchTheme}
        />
      )}
    </header>
  );
}

function ThemeIcon({ theme }: { theme: Theme }) {
  return theme === "light" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />;
}

function MobileMenu({
  onClose,
  onLogout,
  otherTheme,
  onSwitchTheme,
}: {
  onClose: () => void;
  onLogout: () => Promise<void>;
  otherTheme: Theme;
  onSwitchTheme: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { user } = useSession();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const links = [
    <Link to="/">Home</Link>,
    <Link to="/library" search={ALL_GAMES}>
      Library
    </Link>,
    <Link to="/categories">Categories</Link>,
    <Link to="/review" search={{ game: undefined }}>
      Review
    </Link>,
    <Link to="/about">About</Link>,
    <Link to="/contact">Contact</Link>,
    user ? (
      <Link to="/my-library">My library</Link>
    ) : (
      <Link to="/login" search={{ next: undefined }}>
        Log in
      </Link>
    ),
  ];
  return (
    <dialog ref={ref} className="menu-screen" aria-label="Menu" onClose={onClose}>
      <button
        type="button"
        className="menu-close"
        aria-label="Close menu"
        onClick={() => ref.current?.close()}
      >
        <X aria-hidden="true" />
      </button>
      <ul>
        {links.map((link, i) => (
          <li key={i} style={{ "--i": i } as CSSProperties} onClick={() => ref.current?.close()}>
            {link}
          </li>
        ))}
      </ul>
      <div className="btns">
        <button type="button" className="btn ghost" onClick={onSwitchTheme}>
          <ThemeIcon theme={otherTheme} />
          {otherTheme === "light" ? "Light mode" : "Dark mode"}
        </button>
        {user && (
          <button type="button" className="btn ghost" onClick={() => void onLogout()}>
            Log out
          </button>
        )}
      </div>
    </dialog>
  );
}

function SiteFooter() {
  return (
    <footer className="foot">
      <div className="wrap foot-top">
        <p className="foot-line">
          {GAMES.length} games. Zero skill issues (okay, some). Your next larp is one click away.
        </p>
        <nav aria-label="Pages">
          <h2>Explore</h2>
          <ul>
            <li>
              <Link to="/">Home</Link>
            </li>
            <li>
              <Link to="/library" search={ALL_GAMES}>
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
        </nav>
        <nav aria-label="Genres">
          <h2>Genres</h2>
          <ul className="two">
            {GENRES.map((genre) => (
              <li key={genre.slug}>
                <Link to="/genres/$genre" params={{ genre: genre.slug }}>
                  {genre.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Wordmark />
      <div className="wrap foot-end">
        <p>© 2026 GameLarp · Game titles and artwork belong to their respective owners.</p>
        <button
          type="button"
          role="switch"
          aria-checked={motionOn}
          className="switch"
          onClick={() => setMotion(!motionOn)}
        >
          Motion
          <i aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}

/** The giant name in the footer: each letter widens as the pointer comes near it. */
function Wordmark() {
  const ref = useRef<HTMLParagraphElement>(null);
  useMotion(ref, () => {
    const el = ref.current;
    if (!el || !finePointer) return;
    const letters = [...el.children] as HTMLElement[];
    const set = letters.map((letter) =>
      gsap.quickTo(letter, "--w", { duration: 0.6, ease: "power3.out" }),
    );
    const onMove = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const at = ((e.clientX - box.left) / box.width) * letters.length - 0.5;
      set.forEach((to, i) => to(72 + 78 * Math.exp(-((at - i) ** 2) / 2.2)));
    };
    const onLeave = () => set.forEach((to) => to(100));
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  });
  return (
    <p className="foot-mark" ref={ref} aria-hidden="true">
      {[..."GameLarp"].map((letter, i) => (
        <span key={i} style={{ "--w": 100 } as CSSProperties}>
          {letter}
        </span>
      ))}
    </p>
  );
}

/** Says why nothing moves when the system asks for less motion, and offers the switch. */
function MotionNotice() {
  const [open, setOpen] = useState(offBySystem);
  if (!open) return null;
  return (
    <div className="notice" role="status">
      <p>Animations are off because your system asks for less motion</p>
      <button type="button" className="btn sm" onClick={() => setMotion(true)}>
        Turn on
      </button>
      <button
        type="button"
        className="btn sm ghost"
        onClick={() => {
          keepMotionOff();
          setOpen(false);
        }}
      >
        Keep off
      </button>
    </div>
  );
}
