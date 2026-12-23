import { Check } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { passwordChecks } from "@/lib/auth";

interface InputProps {
  id: string;
  name: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
}

/** A labelled field that can complain. */
export function Field({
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

export function PasswordField({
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

/** A code from an authenticator app, or a recovery code. */
export function CodeField({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <Field label="Code" name="code" hint="From your authenticator app, or a recovery code">
      {(props) => (
        <input
          {...props}
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          value={value}
          maxLength={24}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/** Ticks off what a new password still needs. */
export function PasswordRules({ password, confirm }: { password: string; confirm: string }) {
  const checks = passwordChecks(password, confirm);
  const rules: [boolean, string][] = [
    [checks.length, "8 to 72 characters"],
    [checks.upper, "An uppercase letter"],
    [checks.lower, "A lowercase letter"],
    [checks.digit, "A number"],
    [checks.match, "Both passwords match"],
  ];
  return (
    <ul className="rules" aria-label="Password rules">
      {rules.map(([ok, text]) => (
        <li key={text} className={ok ? "ok" : undefined}>
          <Check aria-hidden="true" />
          {text}
          <span className="sr-only">{ok ? " (done)" : " (not yet)"}</span>
        </li>
      ))}
    </ul>
  );
}
