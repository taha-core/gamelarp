import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { Bell, ChevronDown, LogOut, Menu, Palette, Search, X } from "lucide-react";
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
import { Backdrop } from "@/components/Backdrop";
import { LiquidLogo } from "@/components/LiquidLogo";
import { LookPicker } from "@/components/LookPicker";
import { SiteNotice } from "@/components/SiteNotice";
import { GAMES, GENRES, getGameBySlug } from "@/data/catalog";
import { useAccountCache, useLogout, useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { useNotices, usePreferenceSync, useSaveSettings } from "@/hooks/use-settings";
import { rememberLogin, sessionQueryOptions } from "@/lib/auth";
import { openGameDialog, useGameDialog } from "@/lib/game-dialog";
import { gsap, useMotion } from "@/motion/core";
import { finePointer, keepMotionOff, motionOn, offBySystem, setMotion } from "@/motion/prefs";

const SearchOverlay = lazy(() =>
  import("@/components/SearchOverlay").then((m) => ({ default: m.SearchOverlay })),
);

const GameDialog = lazy(() =>
  import("@/components/library/GameDialog").then((m) => ({ default: m.GameDialog })),
);

/** The colour picker; the header and the phone menu both open it. */
const LOOKS_ID = "looks";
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
      <Backdrop />
      <SiteHeader onSearch={() => setSearching(true)} />
      {/* Not inside the header, which takes on dark colours while it is over a game's art. */}
      <div id={LOOKS_ID} className="looks" popover="auto">
        <LookPicker />
      </div>
      <main id="main">{children}</main>
      <SiteFooter />
      {searching && (
        <Suspense fallback={null}>
          <SearchOverlay onClose={() => setSearching(false)} />
        </Suspense>
      )}
      <OpenGameDialog />
      <AccountWatcher />
      <PreferenceSync />
      <MotionNotice />
      <SiteNotice />
    </>
  );
}

function OpenGameDialog() {
  const slug = useGameDialog();
  const game = slug ? getGameBySlug(slug) : undefined;
  if (!game) return null;
  return (
    <Suspense fallback={null}>
      <GameDialog key={game.slug} game={game} onClose={() => openGameDialog(null)} />
    </Suspense>
  );
}

/**
 * Keeps in mind whether somebody is logged in here. When it is someone else than before, who logged
 * in from another tab, what this tab loaded for the last player is dropped.
 */
function AccountWatcher() {
  const { data } = useQuery(sessionQueryOptions);
  const { forget } = useAccountCache();
  const last = useRef(data?.user?.id);
  useEffect(() => {
    if (!data) return;
    rememberLogin(data.authenticated);
    const id = data.user?.id;
    if (last.current !== undefined && id !== undefined && id !== last.current) forget();
    last.current = id ?? last.current;
  }, [data, forget]);
  return null;
}

function PreferenceSync() {
  usePreferenceSync();
  return null;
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
  const synced = useFeature("account");
  const community = useFeature("community");
  const admin = useFeature("admin");
  const unread = useNotices().data?.unread ?? 0;

  useEffect(() => setMenuOpen(false), [pathname]);

  // Shrinks to a bar once the page scrolls. A phone has no room to spare for that while somebody
  // reads down, so there it leaves and comes back as soon as they scroll up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      header.current?.classList.toggle("away", window.innerWidth < 768 && y > last && y > 160);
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
      <Link className="nav-home" to="/" aria-label="GameLarp home">
        <LiquidLogo />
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
        {/* The word is hidden on phones, so the button carries its name itself. */}
        <button type="button" className="nav-search" aria-label="Search" onClick={onSearch}>
          <Search aria-hidden="true" />
          <span>Search</span>
          <kbd aria-hidden="true">/</kbd>
        </button>
        <button type="button" className="nav-theme" aria-label="Colours" popoverTarget={LOOKS_ID}>
          <Palette aria-hidden="true" />
        </button>
        {user && synced && (
          <Link
            to="/account"
            search={{ view: "notifications" }}
            className="nav-theme nav-bell"
            aria-label={unread > 0 ? `Notifications, ${unread} new` : "Notifications"}
          >
            <Bell aria-hidden="true" />
            {unread > 0 && <b aria-hidden="true">{unread > 9 ? "9+" : unread}</b>}
          </Link>
        )}
        {user ? (
          <div className="nav-user has-sub">
            <Link to="/my-library" className="btn sm ghost">
              {user.username}
            </Link>
            <ul className="sub end">
              <li>
                <Link to="/my-library">My library</Link>
              </li>
              {community && (
                <>
                  <li>
                    <Link to="/community">Community</Link>
                  </li>
                  <li>
                    <Link to="/players/$username" params={{ username: user.username }}>
                      Profile
                    </Link>
                  </li>
                </>
              )}
              {synced && (
                <li>
                  <Link to="/account">Account</Link>
                </li>
              )}
              {admin && user.role !== "PLAYER" && (
                <li>
                  <Link to="/admin">Admin</Link>
                </li>
              )}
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
        <MobileMenu onClose={() => setMenuOpen(false)} onLogout={logout} unread={unread} />
      )}
    </header>
  );
}

function MobileMenu({
  onClose,
  onLogout,
  unread,
}: {
  onClose: () => void;
  onLogout: () => Promise<void>;
  unread: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { user } = useSession();
  const account = useFeature("account");
  const community = useFeature("community");
  const admin = useFeature("admin");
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
    ...(community ? [<Link to="/community">Community</Link>] : []),
    ...(admin && user && user.role !== "PLAYER" ? [<Link to="/admin">Admin</Link>] : []),
    ...(user && account
      ? [
          <Link to="/account" search={unread > 0 ? { view: "notifications" } : {}}>
            Account
            {unread > 0 && <span className="n">{unread} new</span>}
          </Link>,
        ]
      : []),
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
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            // An open menu would lie between the picker and the finger.
            ref.current?.close();
            document.getElementById(LOOKS_ID)?.showPopover();
          }}
        >
          <Palette aria-hidden="true" />
          Colours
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
  const { user } = useSession();
  const synced = useFeature("account");
  const community = useFeature("community");
  const save = useSaveSettings();
  const switchMotion = async () => {
    // Before the page reloads, but not for long.
    if (user && synced) {
      const wait = new Promise((resolve) => setTimeout(resolve, 1000));
      await Promise.race([save({ motion: motionOn ? "off" : "on" }), wait]);
    }
    setMotion(!motionOn);
  };
  return (
    <footer className="foot">
      <div className="wrap foot-top">
        <p className="foot-line">{GAMES.length} games. Zero skill issues (okay, some)</p>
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
            {community && (
              <li>
                <Link to="/community">Community</Link>
              </li>
            )}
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
          onClick={() => void switchMotion()}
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
      <p>Your system settings turned animations off</p>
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
