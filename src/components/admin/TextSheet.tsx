import { useState, type FormEvent, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";

/** Asks for a line of text (a reason, an address) before something happens. Stays open on an error. */
export function TextSheet({
  title,
  label,
  action,
  danger = false,
  children,
  onText,
  onClose,
}: {
  title: string;
  label: string;
  action: string;
  danger?: boolean;
  children?: ReactNode;
  onText: (text: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <form
          className="form one"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setBusy(true);
            onText(text.trim()).then(close, (err: unknown) => {
              setError(err instanceof Error ? err.message : "That didn't work.");
              setBusy(false);
            });
          }}
        >
          {children}
          <label className="fld">
            <span>{label}</span>
            <input
              value={text}
              maxLength={300}
              required
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="form-end">
            <button className={danger ? "btn danger" : "btn"} type="submit" disabled={busy}>
              {action}
            </button>
            <button className="btn ghost" type="button" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
