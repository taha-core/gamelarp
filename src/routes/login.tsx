import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { GameArt } from "@/components/GameArt";
import { Page } from "@/components/Page";
import { GAMES } from "@/data/catalog";
import { useAccountCache } from "@/hooks/use-account";
import {
  ANONYMOUS,
  login,
  passwordChecks,
  register,
  safeNextPath,
  sessionQueryOptions,
  validateLogin,
  validateRegister,
  type FieldErrors,
  type User,
} from "@/lib/auth";
import { notify } from "@/lib/notify";
import { gsap, useMotion } from "@/motion/core";

const TITLE = "Log in — GameLarp";
const DESCRIPTION = "Log in or create a free GameLarp account to keep your own game library.";

interface LoginSearch {
  tab?: "register" | undefined;
  next?: string | undefined;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    tab: search["tab"] === "register" ? "register" : undefined,
    next: safeNextPath(search["next"]),
  }),
  // Already logged in: go straight on.
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient
      .ensureQueryData(sessionQueryOptions)
      .catch(() => ANONYMOUS);
    if (session.authenticated) throw redirect({ href: search.next ?? "/my-library" });
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { tab, next } = Route.useSearch();
  const navigate = useNavigate();
  const cache = useAccountCache();
  const isRegister = tab === "register";

  function onLoggedIn(user: User, isNew: boolean) {
    cache.loggedIn(user);
    notify.success(isNew ? `Account ready, ${user.username}` : `Logged in as ${user.username}`);
    void navigate({ href: next ?? "/my-library", replace: true });
  }

  return (
    <Page className="login">
      <CoverWall />
      <div className="login-panel">
        <h1 className="display" data-split="">
          Track every larp
        </h1>
        <p className="lead">
          Your own library: what you&apos;re playing, what you finished, and what you swear
          you&apos;ll start. With hours and notes.
        </p>
        <nav className={isRegister ? "login-tabs second" : "login-tabs"} aria-label="Account">
          <Link
            to="/login"
            search={{ next }}
            replace
            viewTransition={false}
            aria-current={isRegister ? undefined : "page"}
          >
            Log in
          </Link>
          <Link
            to="/login"
            search={{ tab: "register", next }}
            replace
            viewTransition={false}
            aria-current={isRegister ? "page" : undefined}
          >
            Create account
          </Link>
        </nav>
        {isRegister ? (
          <RegisterForm onDone={(user) => onLoggedIn(user, true)} />
        ) : (
          <LoginForm onDone={(user) => onLoggedIn(user, false)} />
        )}
      </div>
    </Page>
  );
}

/** Columns of covers sliding past each other beside the form. */
function CoverWall() {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref, () => {
    gsap.utils.toArray<HTMLElement>(".wall-col").forEach((column, i) => {
      gsap.fromTo(
        column,
        { yPercent: i % 2 ? -50 : 0 },
        { yPercent: i % 2 ? 0 : -50, duration: 90 + i * 14, ease: "none", repeat: -1 },
      );
    });
    gsap.from(".wall-col", { autoAlpha: 0, stagger: 0.12, duration: 1.2 });
  });
  const columns = [0, 1, 2, 3].map((c) => GAMES.filter((_, i) => i % 9 === c * 2).slice(0, 6));
  return (
    <div className="wall" ref={ref} aria-hidden="true">
      {columns.map((games, c) => (
        <div className="wall-col" key={c}>
          {[...games, ...games].map((game, i) => (
            <GameArt key={i} game={game} kind="cover" sizes="200px" eager />
          ))}
        </div>
      ))}
    </div>
  );
}

function LoginForm({ onDone }: { onDone: (user: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validateLogin(email, password);
    setErrors(found);
    setFormError(null);
    if (focusFirstError(formRef.current, found)) return;
    setBusy(true);
    try {
      onDone(await login(email, password));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not log in.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={formRef}
      className="form one"
      onSubmit={handleSubmit}
      onInput={(e) => setErrors((prev) => withoutError(prev, e.target))}
      noValidate
    >
      <Field label="Email" name="email" error={errors["email"]}>
        {(props) => (
          <input
            {...props}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={120}
          />
        )}
      </Field>
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
        error={errors["password"]}
      />
      {formError && (
        <div className="form-error" role="alert">
          {formError}
        </div>
      )}
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Logging in" : "Log in"}
      </button>
    </form>
  );
}

function RegisterForm({ onDone }: { onDone: (user: User) => void }) {
  const [form, setForm] = useState({ username: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const checks = passwordChecks(form.password, form.confirmPassword);
  const set = (field: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validateRegister(form);
    setErrors(found);
    setFormError(null);
    if (focusFirstError(formRef.current, found)) return;
    setBusy(true);
    try {
      onDone(await register(form));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  }

  const rules: [boolean, string][] = [
    [checks.length, "8 to 72 characters"],
    [checks.upper, "An uppercase letter"],
    [checks.lower, "A lowercase letter"],
    [checks.digit, "A number"],
    [checks.match, "Both passwords match"],
  ];

  return (
    <form
      ref={formRef}
      className="form one"
      onSubmit={handleSubmit}
      onInput={(e) => setErrors((prev) => withoutError(prev, e.target))}
      noValidate
    >
      <Field
        label="Username"
        name="username"
        error={errors["username"]}
        hint="3 to 20 letters, numbers or underscores"
      >
        {(props) => (
          <input
            {...props}
            autoComplete="username"
            value={form.username}
            onChange={(e) => set("username")(e.target.value)}
            maxLength={20}
          />
        )}
      </Field>
      <Field label="Email" name="email" error={errors["email"]}>
        {(props) => (
          <input
            {...props}
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => set("email")(e.target.value)}
            maxLength={120}
          />
        )}
      </Field>
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        value={form.password}
        onChange={set("password")}
        error={errors["password"]}
      />
      <PasswordField
        label="Confirm password"
        name="confirmPassword"
        autoComplete="new-password"
        value={form.confirmPassword}
        onChange={set("confirmPassword")}
        error={errors["confirmPassword"]}
      />
      <ul className="rules" aria-label="Password rules">
        {rules.map(([ok, text]) => (
          <li key={text} className={ok ? "ok" : undefined}>
            <Check aria-hidden="true" />
            {text}
            <span className="sr-only">{ok ? " (done)" : " (not yet)"}</span>
          </li>
        ))}
      </ul>
      {formError && (
        <div className="form-error" role="alert">
          {formError}
        </div>
      )}
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Creating account" : "Create account"}
      </button>
    </form>
  );
}

interface InputProps {
  id: string;
  name: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
}

function Field({
  label,
  name,
  error,
  hint,
  children,
}: {
  label: string;
  name: string;
  error?: string | undefined;
  hint?: string;
  children: (props: InputProps) => ReactNode;
}) {
  const id = useId();
  const describedBy = [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return (
    <div className={error ? "fld bad" : "fld"}>
      <label htmlFor={id}>
        <span>{label}</span>
      </label>
      {children({
        id,
        name,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && !error && <small id={`${id}-hint`}>{hint}</small>}
      {error && (
        <small id={`${id}-err`} className="fld-err">
          {error}
        </small>
      )}
    </div>
  );
}

function PasswordField({
  label,
  name,
  autoComplete,
  value,
  onChange,
  error,
}: {
  label: string;
  name: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} name={name} error={error}>
      {(props) => (
        <div className="pw">
          <input
            {...props}
            type={shown ? "text" : "password"}
            autoComplete={autoComplete}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            maxLength={128}
          />
          <button
            type="button"
            className="pw-eye"
            aria-pressed={shown}
            aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            onClick={() => setShown((prev) => !prev)}
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
      )}
    </Field>
  );
}

/** Focuses the first field with an error. Returns true if there was one. */
/** A field stops complaining as soon as it is edited. */
function withoutError(errors: FieldErrors, field: EventTarget): FieldErrors {
  const { name } = field as HTMLInputElement;
  return Object.fromEntries(Object.entries(errors).filter(([key]) => key !== name));
}

function focusFirstError(form: HTMLFormElement | null, errors: FieldErrors): boolean {
  const first = Object.keys(errors)[0];
  if (!first) return false;
  form?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  return true;
}
