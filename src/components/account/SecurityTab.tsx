import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Field } from "@/components/Field";
import { ProofSheet } from "@/components/account/ProofSheet";
import { Setting } from "@/components/account/Setting";
import { Sheet } from "@/components/Sheet";
import {
  accountQueryOptions,
  confirmTwoFactor,
  disableTwoFactor,
  endOtherSessions,
  newRecoveryCodes,
  startTwoFactor,
  type Account,
  type Proof,
} from "@/lib/account";
import { saveFile } from "@/lib/download";
import { notify } from "@/lib/notify";

type Step =
  | { kind: "ask"; what: "start" | "disable" | "codes" | "sessions" }
  | { kind: "scan"; secret: string; qrSize: number; qrPath: string }
  | { kind: "codes"; codes: string[] };

const ASK = {
  start: { title: "Set up two-factor login", action: "Continue" },
  disable: { title: "Turn off two-factor login", action: "Turn it off" },
  codes: { title: "New recovery codes", action: "Make new codes" },
  sessions: { title: "Log out everywhere else", action: "Log them out" },
};

/** Two-factor login and where the account is logged in. */
export default function SecurityTab({ account }: { account: Account }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step | null>(null);
  const reload = () => queryClient.invalidateQueries({ queryKey: accountQueryOptions.queryKey });

  const act = async (what: keyof typeof ASK, proof: Proof) => {
    if (what === "start") {
      setStep({ kind: "scan", ...(await startTwoFactor(proof)) });
    } else if (what === "codes") {
      setStep({ kind: "codes", codes: (await newRecoveryCodes(proof)).recoveryCodes });
    } else if (what === "disable") {
      await disableTwoFactor(proof);
      notify.success("Two-factor login is off");
    } else {
      await endOtherSessions(proof);
      notify.success("Every other device is logged out");
    }
    await reload();
  };

  return (
    <div className="settings">
      <Setting
        title="Two-factor login"
        text="Logging in then also takes a code from an app on your phone. If the phone is gone, a recovery code gets you in"
      >
        {account.twoFactor ? (
          <>
            <p className="setting-value">
              On
              <small>
                {account.recoveryCodesLeft} recovery{" "}
                {account.recoveryCodesLeft === 1 ? "code" : "codes"} left
              </small>
            </p>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setStep({ kind: "ask", what: "codes" })}
            >
              New recovery codes
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setStep({ kind: "ask", what: "start" })}
            >
              Use another phone
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setStep({ kind: "ask", what: "disable" })}
            >
              Turn off
            </button>
          </>
        ) : account.twoFactorAvailable ? (
          <button
            type="button"
            className="btn sm"
            onClick={() => setStep({ kind: "ask", what: "start" })}
          >
            Set it up
          </button>
        ) : (
          <p className="meta">Not set up on this server. It needs a secret key first</p>
        )}
      </Setting>
      <Setting title="Other devices" text="Logs out every browser except this one">
        <button
          type="button"
          className="btn sm ghost"
          onClick={() => setStep({ kind: "ask", what: "sessions" })}
        >
          Log out everywhere else
        </button>
      </Setting>
      {step?.kind === "ask" && (
        <ProofSheet
          key={step.what}
          {...ASK[step.what]}
          twoFactor={account.twoFactor}
          onProof={(proof) => act(step.what, proof)}
          onClose={() => setStep((now) => (now === step ? null : now))}
        />
      )}
      {step?.kind === "scan" && (
        <ScanSheet
          {...step}
          onDone={(codes) => {
            setStep({ kind: "codes", codes });
            void reload();
          }}
          onClose={() => setStep((now) => (now === step ? null : now))}
        />
      )}
      {step?.kind === "codes" && <CodesSheet codes={step.codes} onClose={() => setStep(null)} />}
    </div>
  );
}

function ScanSheet({
  secret,
  qrSize,
  qrPath,
  onDone,
  onClose,
}: {
  secret: string;
  qrSize: number;
  qrPath: string;
  onDone: (codes: string[]) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onDone((await confirmTwoFactor(code)).recoveryCodes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
      setBusy(false);
    }
  }

  return (
    <Sheet title="Scan this with your app" onClose={onClose}>
      {(close) => (
        <form className="form one" onSubmit={submit}>
          <svg className="qr" viewBox={`-4 -4 ${qrSize + 8} ${qrSize + 8}`} role="img">
            <title>QR code for your authenticator app</title>
            <path d={qrPath} />
          </svg>
          <p className="meta">
            Can&apos;t scan it? Type this into the app:{" "}
            <code>{secret.match(/.{4}/g)?.join(" ")}</code>
          </p>
          <Field label="The code the app shows" name="code">
            {(props) => (
              <input
                {...props}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="form-end">
            <button className="btn" type="submit" disabled={busy || code.trim().length < 6}>
              Turn it on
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

function CodesSheet({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  return (
    <Sheet title="Keep these somewhere safe" onClose={onClose}>
      {(close) => (
        <div className="stack-s">
          <p>
            Each of these gets you in once, without your phone. They are shown only now, and older
            ones no longer work.
          </p>
          <ol className="codes">
            {codes.map((code) => (
              <li key={code}>
                <code>{code}</code>
              </li>
            ))}
          </ol>
          <div className="form-end">
            <button
              type="button"
              className="btn"
              onClick={() =>
                saveFile("gamelarp-recovery-codes.txt", codes.join("\n") + "\n", "text/plain")
              }
            >
              Save as a file
            </button>
            <button type="button" className="btn ghost" onClick={close}>
              I kept them
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
