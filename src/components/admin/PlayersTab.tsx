import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { ProofSheet } from "@/components/account/ProofSheet";
import { Segmented } from "@/components/Segmented";
import { Loaded } from "@/components/admin/Loaded";
import { TextSheet } from "@/components/admin/TextSheet";
import { useFailure, useSession } from "@/hooks/use-account";
import { accountQueryOptions } from "@/lib/account";
import { adminApi, playersQueryOptions, type Account, type Role } from "@/lib/admin";
import { showDate, showDay } from "@/lib/days";
import { notify } from "@/lib/notify";

const ROLES: Record<Role, string> = {
  PLAYER: "Player",
  MODERATOR: "Moderator",
  ADMIN: "Administrator",
};

export default function PlayersTab() {
  const [text, setText] = useState("");
  const [show, setShow] = useState("all");
  const [page, setPage] = useState(1);
  const q = useDeferredValue(text.trim());
  const found = useQuery({
    ...playersQueryOptions(q, show, page),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="stack-s">
      <label className="field-icon find-people">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="Find an account by username or email"
          placeholder="Username or email"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <Segmented
        label="Which accounts"
        options={[
          { value: "all", label: "Everyone" },
          { value: "staff", label: "Staff" },
          { value: "suspended", label: "Suspended" },
        ]}
        value={show}
        onChange={(value) => {
          setShow(value);
          setPage(1);
        }}
      />
      <Loaded query={found}>
        {({ items, more }) => (
          <>
            {items.length === 0 && (
              <div className="empty small">
                <h2>No account fits that</h2>
              </div>
            )}
            <ul className="cases">
              {items.map((account) => (
                <AccountRow key={account.id} account={account} />
              ))}
            </ul>
            {(page > 1 || more) && (
              <div className="btns">
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Newer
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={!more}
                  onClick={() => setPage(page + 1)}
                >
                  Older
                </button>
              </div>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

function AccountRow({ account }: { account: Account }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const { user } = useSession();
  const twoFactor = useQuery(accountQueryOptions).data?.twoFactor ?? false;
  const [suspending, setSuspending] = useState(false);
  const [role, setRole] = useState<Role | null>(null);
  const reload = () => queryClient.invalidateQueries({ queryKey: ["admin"] });
  const { username, suspendedAt } = account;
  return (
    <li>
      <header>
        <h3>{username}</h3>
        <p className="meta">
          <span>{account.email}</span>
          {!account.verified && <span>Email not confirmed</span>}
          <span>Since {showDate(account.createdAt)}</span>
          <span>
            {account.lastActive ? `Last here ${showDay(account.lastActive)}` : "Not seen lately"}
          </span>
        </p>
      </header>
      <p className="meta">
        <span>{account.games === 1 ? "1 game" : `${account.games} games`}</span>
        <span>{account.reviews === 1 ? "1 review" : `${account.reviews} reviews`}</span>
        {account.upheldReports > 0 && <span>{account.upheldReports} times reported rightly</span>}
      </p>
      {suspendedAt && (
        <p>
          Suspended {showDate(suspendedAt)}: {account.suspendedReason}
        </p>
      )}
      <div className="btns">
        <select
          aria-label={`Role of ${username}`}
          value={account.role}
          onChange={(e) => setRole(e.target.value as Role)}
        >
          {(Object.keys(ROLES) as Role[]).map((value) => (
            <option key={value} value={value}>
              {ROLES[value]}
            </option>
          ))}
        </select>
        {suspendedAt ? (
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => void adminApi.restore(account.id).then(reload, fail)}
          >
            Let them back in
          </button>
        ) : (
          account.id !== user?.id && (
            <button type="button" className="btn sm danger" onClick={() => setSuspending(true)}>
              Suspend
            </button>
          )
        )}
      </div>
      {suspending && (
        <TextSheet
          title={`Suspend ${username}`}
          label="Reason"
          action="Suspend"
          danger
          onText={async (reason) => {
            await adminApi.suspend(account.id, reason);
            await reload();
            notify.success(`${username} is suspended`);
          }}
          onClose={() => setSuspending(false)}
        >
          <p>
            They are logged out now and can&apos;t log in again until you let them. Their library
            and posts stay. They see your reason when they try to log in.
          </p>
        </TextSheet>
      )}
      {role && role !== account.role && (
        <ProofSheet
          title={`Make ${username} ${role === "ADMIN" ? "an administrator" : role === "MODERATOR" ? "a moderator" : "a normal player"}`}
          action="Change the role"
          twoFactor={twoFactor}
          onProof={async (proof) => {
            await adminApi.setRole(account.id, role, proof);
            await reload();
            notify.success(`${username}: ${ROLES[role]}`);
          }}
          onClose={() => setRole(null)}
        >
          <p>
            {role === "ADMIN"
              ? "Administrators can change the catalog, read messages and manage every account."
              : role === "MODERATOR"
                ? "Moderators decide about reported posts and profiles, and nothing else."
                : "They lose every staff right at once."}
          </p>
        </ProofSheet>
      )}
    </li>
  );
}
