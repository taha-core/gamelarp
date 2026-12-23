import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { CodeField, Field, PasswordField, PasswordRules } from "@/components/Field";
import { GameArt } from "@/components/GameArt";
import { Page } from "@/components/Page";
import { GAMES } from "@/data/catalog";
import { useAccountCache } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { forgotPassword, needsCode } from "@/lib/account";
import {
  ANONYMOUS,
  login,
  register,
  safeNextPath,
  sessionQueryOptions,
  validateLogin,
  validateRegister,
  type FieldErrors,
  type User,
} from "@/lib/auth";
import { PREVIEW, PREVIEW_MESSAGE } from "@/lib/mode";
import { notify } from "@/lib/notify";

const TITLE = "Log in — GameLarp";
const DESCRIPTION = "Log in or create a free GameLarp account to keep your own game library.";

interface LoginSearch {
  tab?: "register" | "forgot" | undefined;
  next?: string | undefined;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    tab: search["tab"] === "register" || search["tab"] === "forgot" ? search["tab"] : undefined,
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
        {PREVIEW ? (
          <p className="form-note">{PREVIEW_MESSAGE}</p>
        ) : tab === "forgot" ? (
          <ForgotForm />
        ) : isRegister ? (
          <RegisterForm onDone={(user) => onLoggedIn(user, true)} />
        ) : (
          <LoginForm onDone={(user) => onLoggedIn(user, false)} />
        )}
      </div>
    </Page>
  );
}

/** Staggered columns of covers beside the form. */
function CoverWall() {
  const columns = [0, 1, 2, 3].map((c) => GAMES.filter((_, i) => i % 9 === c * 2).slice(0, 6));
  return (
    <div className="wall" aria-hidden="true">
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
  // Null until the server asks for a code: only accounts with two-factor login need one.
  const [code, setCode] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const recovery = useFeature("account");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validateLogin(email, password);
    setErrors(found);
    setFormError(null);
    if (focusFirstError(formRef.current, found)) return;
    setBusy(true);
    try {
      onDone(await login(email, password, code ?? undefined));
    } catch (err) {
      if (needsCode(err)) {
        // The first time it's a question, not a mistake.
        setFormError(code === null ? null : err.message);
        setCode("");
        return;
      }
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
      {code !== null && <CodeField value={code} onChange={setCode} autoFocus />}
      {formError && (
        <div className="form-error" role="alert">
          {formError}
        </div>
      )}
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Logging in" : "Log in"}
      </button>
      {recovery && (
        <Link className="text-link" to="/login" search={(prev) => ({ ...prev, tab: "forgot" })}>
          Forgot your password
        </Link>
      )}
    </form>
  );
}

/** Says the same whether or not the address has an account. */
function ForgotForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setAnswer((await forgotPassword(email)).message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the link.");
    } finally {
      setBusy(false);
    }
  }

  if (answer) {
    return (
      <div className="form-success" role="status">
        {answer}
      </div>
    );
  }
  return (
    <form className="form one" onSubmit={handleSubmit}>
      <Field label="Email" name="email" hint="We'll send a link to pick a new password">
        {(props) => (
          <input
            {...props}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={120}
          />
        )}
      </Field>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Sending" : "Send the link"}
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
      <PasswordRules password={form.password} confirm={form.confirmPassword} />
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
