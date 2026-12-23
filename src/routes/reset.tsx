import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { PasswordField, PasswordRules } from "@/components/Field";
import { Page } from "@/components/Page";
import { useAccountCache } from "@/hooks/use-account";
import { resetPassword } from "@/lib/account";
import { ApiError } from "@/lib/api";
import { notify } from "@/lib/notify";

export const Route = createFileRoute("/reset")({
  validateSearch: (search: Record<string, unknown>) => ({ token: String(search["token"] ?? "") }),
  head: () => ({
    meta: [
      { title: "Pick a new password — GameLarp" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ResetPage,
});

function ResetPage() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const cache = useAccountCache();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { message } = await resetPassword(token, password, again);
      cache.loggedOut();
      notify.success(message);
      void navigate({ to: "/login", search: { next: undefined }, replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError("That didn't work.", 0));
      setBusy(false);
    }
  }

  return (
    <Page className="wrap narrow">
      <header className="page-head">
        <h1 className="display">Pick a new password</h1>
        <p className="lead">It logs you out everywhere else</p>
      </header>
      <form className="form one" onSubmit={submit}>
        <PasswordField
          label="New password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
        />
        <PasswordField
          label="New password again"
          name="confirmPassword"
          autoComplete="new-password"
          value={again}
          onChange={setAgain}
        />
        <PasswordRules password={password} confirm={again} />
        {error && (
          <div className="form-error" role="alert">
            {error.message}
            {error.status === 410 && (
              <Link className="btn sm ghost" to="/login" search={{ tab: "forgot" }}>
                Get a new link
              </Link>
            )}
          </div>
        )}
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
          Save the password
        </button>
      </form>
    </Page>
  );
}
