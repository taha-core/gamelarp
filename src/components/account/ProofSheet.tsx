import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { CodeField, PasswordField } from "@/components/Field";
import { Sheet } from "@/components/Sheet";
import { accountQueryOptions, type Proof } from "@/lib/account";

/**
 * Asks for the password (and a code, with two-factor login) before something sensitive happens.
 * Players without a password must have just logged in instead; the server checks that.
 * Stays open with the server's answer when it refuses.
 */
export function ProofSheet({
  title,
  action,
  danger,
  onProof,
  onClose,
  children,
}: {
  title: string;
  action: string;
  danger?: boolean;
  onProof: (proof: Proof) => Promise<void>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const account = useQuery(accountQueryOptions).data;
  const hasPassword = account?.password ?? true;
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => {
        async function submit(e: FormEvent) {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await onProof({ password, code: code || undefined });
            close();
          } catch (err) {
            setError(err instanceof Error ? err.message : "That didn't work.");
            setBusy(false);
          }
        }
        return (
          <form className="form one" onSubmit={submit}>
            {children}
            {hasPassword && (
              <PasswordField
                label="Current password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={setPassword}
              />
            )}
            {account?.twoFactor && <CodeField value={code} onChange={setCode} />}
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <div className="form-end">
              <button
                className={danger ? "btn danger" : "btn"}
                type="submit"
                disabled={busy || (hasPassword && !password)}
                aria-busy={busy}
              >
                {action}
              </button>
              <button className="btn ghost" type="button" onClick={close}>
                Cancel
              </button>
            </div>
          </form>
        );
      }}
    </Sheet>
  );
}
