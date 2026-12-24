import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Field, PasswordField, PasswordRules } from "@/components/Field";
import { ProofSheet } from "@/components/account/ProofSheet";
import { Setting } from "@/components/account/Setting";
import { useFailure } from "@/hooks/use-account";
import {
  accountQueryOptions,
  addLogin,
  changeEmail,
  changePassword,
  changeUsername,
  resendVerification,
  type Account,
  type Proof,
} from "@/lib/account";
import { sessionQueryOptions } from "@/lib/auth";
import { notify } from "@/lib/notify";

type Change = "username" | "email" | "password" | "login";

const TITLES: Record<Change, string> = {
  username: "Change your username",
  email: "Change your email",
  password: "Change your password",
  login: "Add an email and a password",
};

/** Name, email and password. */
export default function BasicsTab({ account }: { account: Account }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [change, setChange] = useState<Change | null>(null);
  const [value, setValue] = useState("");
  const [again, setAgain] = useState("");
  const [email, setEmail] = useState("");
  const { user } = account;

  const start = (what: Change) => {
    setValue(what === "username" ? user.username : "");
    setAgain("");
    setChange(what);
  };
  const show = (next: Account) => {
    queryClient.setQueryData(accountQueryOptions.queryKey, next);
    queryClient.setQueryData(sessionQueryOptions.queryKey, {
      authenticated: true,
      user: next.user,
    });
  };
  const save = async (proof: Proof) => {
    if (change === "username") {
      show(await changeUsername(proof, value));
      notify.success("Username changed");
    } else if (change === "email") {
      show(await changeEmail(proof, value));
      notify.success("Check the new address for a link");
    } else if (change === "login") {
      show(await addLogin(proof, email, value, again));
      notify.success("You can log in with your email too now");
    } else {
      show(await changePassword(proof, value, again));
      notify.success("Password changed, other devices are logged out");
    }
  };
  const resend = async () => {
    try {
      show(await resendVerification());
      notify.success("Link sent");
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="settings">
      <Setting title="Username" text="Old names keep leading to you, and nobody else can take them">
        <p className="setting-value">{user.username}</p>
        <button type="button" className="btn sm ghost" onClick={() => start("username")}>
          Change
        </button>
      </Setting>
      {!account.password && (
        <Setting
          title="Email and password"
          text="Steam or Discord logs you in. With an email and a password you get in without them too"
        >
          <button type="button" className="btn sm" onClick={() => start("login")}>
            Add them
          </button>
        </Setting>
      )}
      {account.password && (
        <>
          <Setting title="Email" text="You log in with it. Other players never see it">
            <p className="setting-value">
              {user.email}
              <small>
                {account.pendingEmail
                  ? `Waiting for you to confirm ${account.pendingEmail}. Until then this one stays`
                  : user.emailVerified
                    ? "Confirmed"
                    : account.mail
                      ? "Not confirmed yet"
                      : "This server doesn't send emails, so it can't be confirmed"}
              </small>
            </p>
            {account.mail && (account.pendingEmail || !user.emailVerified) && (
              <button type="button" className="btn sm ghost" onClick={() => void resend()}>
                Send the link again
              </button>
            )}
            {account.mail && (
              <button type="button" className="btn sm ghost" onClick={() => start("email")}>
                Change
              </button>
            )}
          </Setting>
          <Setting title="Password" text="Changing it logs out every other device">
            <button type="button" className="btn sm ghost" onClick={() => start("password")}>
              Change password
            </button>
          </Setting>
        </>
      )}
      {change && (
        <ProofSheet
          title={TITLES[change]}
          action={change === "email" ? "Send a link to confirm it" : "Save"}
          onProof={save}
          onClose={() => setChange(null)}
        >
          {change === "login" && (
            <Field label="Email" name="email">
              {(props) => (
                <input
                  {...props}
                  type="email"
                  autoComplete="email"
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>
          )}
          {change === "password" || change === "login" ? (
            <>
              <PasswordField
                label="New password"
                name="new-password"
                autoComplete="new-password"
                value={value}
                onChange={setValue}
              />
              <PasswordField
                label="New password again"
                name="confirm-password"
                autoComplete="new-password"
                value={again}
                onChange={setAgain}
              />
              <PasswordRules password={value} confirm={again} />
            </>
          ) : (
            <Field label={change === "email" ? "New email" : "New username"} name={change}>
              {(props) => (
                <input
                  {...props}
                  type={change === "email" ? "email" : "text"}
                  autoComplete={change}
                  maxLength={change === "email" ? 120 : 20}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              )}
            </Field>
          )}
        </ProofSheet>
      )}
    </div>
  );
}
