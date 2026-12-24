import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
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
  finishLogin,
  login,
  providersQueryOptions,
  register,
  safeNextPath,
  sessionQueryOptions,
  startLogin,
  usernameFrom,
  validateLogin,
  validateRegister,
  wasLoggedIn,
  visitorQueryOptions,
  type FieldErrors,
  type User,
  type Visitor,
} from "@/lib/auth";
import { PROVIDER_LABELS } from "@/lib/connections";
import { PREVIEW, PREVIEW_MESSAGE } from "@/lib/mode";
import { notify } from "@/lib/notify";

const TITLE = "Log in — GameLarp";
const DESCRIPTION = "Log in or create a free GameLarp account to keep your own game library.";

/** How a visit to Steam or Discord ended, when it didn't log anybody in. */
const PROBLEMS = {
  denied: (name: string) => `${name} didn't confirm it, so you aren't logged in`,
  expired: () => "That took too long, or it came back to another browser. Start again",
  down: (name: string) => `${name} didn't answer. Try again in a few minutes`,
  suspended: () => "This account is suspended. If you think that's a mistake, write to us",
};
type Problem = keyof typeof PROBLEMS;

interface LoginSearch {
  tab?: "register" | "forgot" | undefined;
  next?: string | undefined;
  /** Added by the server when Steam or Discord sent the browser back. */
  provider?: string | undefined;
  outcome?: Problem | undefined;
  step?: "finish" | undefined;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    tab: search["tab"] === "register" || search["tab"] === "forgot" ? search["tab"] : undefined,
    next: safeNextPath(search["next"]),
    provider: typeof search["provider"] === "string" ? search["provider"] : undefined,
    outcome: (Object.keys(PROBLEMS) as Problem[]).find((one) => one === search["outcome"]),
    step: search["step"] === "finish" ? "finish" : undefined,
  }),
  // Already logged in: go straight on. That is also how a login with Steam or Discord ends. Nobody
  // else has to wait for the server to say who they are before they see the form.
  beforeLoad: async ({ context, search }) => {
    if (!wasLoggedIn() && !search.provider) return;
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
  const { tab, next, provider, outcome, step } = Route.useSearch();
  const navigate = useNavigate();
  const cache = useAccountCache();
  const isRegister = tab === "register";

  const from = PROVIDER_LABELS[provider?.toUpperCase() ?? ""];

  function onLoggedIn(user: User, isNew: boolean, start = "/my-library") {
    cache.loggedIn(user);
    notify.success(isNew ? `Account ready, ${user.username}` : `Logged in as ${user.username}`);
    void navigate({ href: next ?? start, replace: true });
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
        {step === "finish" && !PREVIEW ? (
          <FinishLogin next={next} onDone={onLoggedIn} />
        ) : (
          <>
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
            ) : (
              <>
                {outcome && (
                  <p className="form-error" role="alert">
                    {PROBLEMS[outcome](from ?? "The other site")}
                  </p>
                )}
                <LoginWith next={next} />
                {isRegister ? (
                  <RegisterForm onDone={(user) => onLoggedIn(user, true)} />
                ) : (
                  <LoginForm onDone={(user) => onLoggedIn(user, false)} />
                )}
              </>
            )}
          </>
        )}
      </div>
    </Page>
  );
}

/** Steam and Discord instead of a password. The row keeps its height until the server said which it has. */
function LoginWith({ next }: { next: string | undefined }) {
  const on = useFeature("connections");
  const { data, isError } = useQuery({ ...providersQueryOptions, enabled: on });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!on || isError || data?.length === 0) return null;

  async function go(provider: string) {
    setBusy(true);
    setError(null);
    try {
      window.location.assign((await startLogin(provider, next)).url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-with">
      <p>Continue with</p>
      <div>
        {data?.map((provider) => (
          <button
            key={provider}
            type="button"
            className="btn ghost"
            aria-label={`Continue with ${PROVIDER_LABELS[provider]}`}
            disabled={busy}
            onClick={() => void go(provider)}
          >
            {PROVIDER_LABELS[provider]}
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p>Or with your email</p>
    </div>
  );
}

/** Back from Steam or Discord, and one thing is still missing. */
function FinishLogin({
  next,
  onDone,
}: {
  next: string | undefined;
  onDone: (user: User, isNew: boolean, start?: string) => void;
}) {
  const visitor = useQuery(visitorQueryOptions);
  if (visitor.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  return (
    <>
      {visitor.data ? (
        <FinishForm visitor={visitor.data} onDone={onDone} />
      ) : (
        <p className="form-error" role="alert">
          {visitor.error?.message}
        </p>
      )}
      <p className="login-back">
        <Link className="text-link" to="/login" search={{ next }} replace>
          Back to logging in
        </Link>
      </p>
    </>
  );
}

function FinishForm({
  visitor,
  onDone,
}: {
  visitor: Visitor;
  onDone: (user: User, isNew: boolean, start?: string) => void;
}) {
  const isNew = visitor.needs === "USERNAME";
  const label = PROVIDER_LABELS[visitor.provider] ?? visitor.provider;
  const [value, setValue] = useState(() => (isNew ? usernameFrom(visitor.name) : ""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await finishLogin(isNew ? { username: value.trim() } : { code: value });
      // Somebody new from Steam can bring their games along right away.
      onDone(
        user,
        isNew,
        isNew && visitor.provider === "STEAM" ? "/account?view=connections" : undefined,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <form className="form one" onSubmit={handleSubmit} noValidate>
      <p>
        {visitor.name ? `${label} says you're ${visitor.name}.` : `You're logged in at ${label}.`}{" "}
        {isNew
          ? "Pick a username and your account is ready."
          : "Your GameLarp account also asks for a code."}
      </p>
      {isNew ? (
        <Field label="Username" name="username" hint="3 to 20 letters, numbers or underscores">
          {(props) => (
            <input
              {...props}
              autoComplete="username"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={20}
              autoFocus
            />
          )}
        </Field>
      ) : (
        <CodeField value={value} onChange={setValue} autoFocus />
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <button className="btn" type="submit" disabled={busy || !value.trim()} aria-busy={busy}>
        {isNew ? "Create account" : "Log in"}
      </button>
      {isNew && (
        <p className="meta">
          Already have a GameLarp account? Log in to it first and connect {label} under Your account
        </p>
      )}
    </form>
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
  const { next } = Route.useSearch();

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
        <Link className="text-link" to="/login" search={{ tab: "forgot", next }}>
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
