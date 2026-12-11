import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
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
    notify.success(
      isNew ? `Welcome to GameLarp, ${user.username}!` : `Welcome back, ${user.username}!`,
    );
    void navigate({ href: next ?? "/my-library", replace: true });
  }

  return (
    <section className="page-head">
      <div className="wrap gl-auth">
        <div className="gl-auth-pitch">
          <span className="sticker">PLAYER ACCOUNT</span>
          <h1 className="gl-h1">
            Track every <span className="hl">larp.</span>
          </h1>
          <p className="lead">
            A free account gives you your own library: everything you&apos;re playing, finished or
            swearing you&apos;ll start.
          </p>
          <ul>
            <li>Sort games into Playing, Completed, Plan to play, On hold and Dropped</li>
            <li>Log your hours and keep notes on every run</li>
            <li>See your status on every game card as you browse</li>
          </ul>
        </div>

        <div className="glass gl-auth-card">
          <nav className="gl-auth-tabs" aria-label="Account">
            <Link
              to="/login"
              search={{ next }}
              replace
              className={isRegister ? undefined : "on"}
              aria-current={isRegister ? undefined : "page"}
            >
              Log in
            </Link>
            <Link
              to="/login"
              search={{ tab: "register", next }}
              replace
              className={isRegister ? "on" : undefined}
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
      </div>
    </section>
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
    <form ref={formRef} className="gl-form" onSubmit={handleSubmit} noValidate>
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
        {busy ? "Logging in…" : "Log in →"}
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
    <form ref={formRef} className="gl-form" onSubmit={handleSubmit} noValidate>
      <Field
        label="Username"
        name="username"
        error={errors["username"]}
        hint="3–20 letters, numbers or underscores."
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
      <ul className="gl-rules" aria-label="Password rules">
        {rules.map(([ok, text]) => (
          <li key={text} className={ok ? "ok" : undefined}>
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
        {busy ? "Creating account…" : "Create account →"}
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
      {hint && !error && (
        <small id={`${id}-hint`} className="muted">
          {hint}
        </small>
      )}
      {error && (
        <small id={`${id}-err`} className="gl-err">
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
        <div className="gl-pw">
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
            className="gl-eye"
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
function focusFirstError(form: HTMLFormElement | null, errors: FieldErrors): boolean {
  const first = Object.keys(errors)[0];
  if (!first) return false;
  form?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  return true;
}
