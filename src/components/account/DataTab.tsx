import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Field } from "@/components/Field";
import { ProofSheet } from "@/components/account/ProofSheet";
import { Setting } from "@/components/account/Setting";
import { useAccountCache, useFailure } from "@/hooks/use-account";
import { deleteAccount, type Account } from "@/lib/account";
import { api } from "@/lib/api";
import { saveFile } from "@/lib/download";
import { notify } from "@/lib/notify";

/** Taking everything along, and leaving. */
export default function DataTab({ account }: { account: Account }) {
  const fail = useFailure();
  const cache = useAccountCache();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const [name, setName] = useState("");
  const [posts, setPosts] = useState<"keep" | "delete">("delete");
  const { username } = account.user;

  const download = async () => {
    try {
      const file = await api<string>("/me/account/export", { text: true });
      saveFile("gamelarp-account.json", file, "application/json");
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="settings">
      <Setting
        title="A copy of everything"
        text="Your account, library, notes, history and everything you wrote, as one JSON file. Passwords and keys aren't in it"
      >
        <button type="button" className="btn sm ghost" onClick={() => void download()}>
          Download it
        </button>
        <Link className="text-link" to="/my-library" search={{ view: "files" }}>
          Only the library, as a spreadsheet
        </Link>
      </Setting>
      <Setting
        title="Delete your account"
        text="Deletes your library, notes, history, collections, friends and connections at once. Nobody can bring them back"
      >
        <button type="button" className="btn sm danger" onClick={() => setLeaving(true)}>
          Delete my account
        </button>
      </Setting>
      {leaving && (
        <ProofSheet
          title="Delete your account"
          action="Delete it for good"
          danger
          twoFactor={account.twoFactor}
          onProof={async (proof) => {
            await deleteAccount(proof, name, posts === "keep");
            cache.loggedOut();
            notify.success("Your account is deleted");
            void navigate({ to: "/" });
          }}
          onClose={() => setLeaving(false)}
        >
          <p>
            Your library, notes, history, collections, tags, friends and connections are deleted
            right away. Reviews you wrote without logging in were never tied to the account, so they
            stay.
          </p>
          <fieldset className="fld">
            <legend>What you wrote for others</legend>
            <label className="chk">
              <input
                type="radio"
                name="posts"
                checked={posts === "delete"}
                onChange={() => setPosts("delete")}
              />
              Delete my reviews, discussions and replies too
            </label>
            <label className="chk">
              <input
                type="radio"
                name="posts"
                checked={posts === "keep"}
                onChange={() => setPosts("keep")}
              />
              Keep them, signed &quot;Deleted player&quot;
            </label>
          </fieldset>
          <Field label={`Type ${username} to confirm`} name="username">
            {(props) => (
              <input
                {...props}
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
        </ProofSheet>
      )}
    </div>
  );
}
