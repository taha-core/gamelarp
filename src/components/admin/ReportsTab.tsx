import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Segmented } from "@/components/Segmented";
import { Loaded } from "@/components/admin/Loaded";
import { TextSheet } from "@/components/admin/TextSheet";
import { getGameBySlug } from "@/data/catalog";
import { useFailure } from "@/hooks/use-account";
import { adminApi, reportsQueryOptions, type Case, type CaseType } from "@/lib/admin";
import { REPORT_REASONS } from "@/lib/community";
import { showAgo } from "@/lib/days";
import { notify } from "@/lib/notify";

const WHAT: Record<CaseType, string> = {
  REVIEW: "Review",
  THREAD: "Discussion",
  REPLY: "Answer",
  LISTING: "Partner listing",
  PLAYER: "Profile",
};

export default function ReportsTab() {
  const [done, setDone] = useState("open");
  const reports = useQuery(reportsQueryOptions(done === "done"));
  return (
    <div className="stack-s">
      <Segmented
        label="Which reports"
        options={[
          { value: "open", label: "To decide" },
          { value: "done", label: "Decided" },
        ]}
        value={done}
        onChange={setDone}
      />
      <Loaded query={reports}>
        {(cases) =>
          cases.length === 0 ? (
            <div className="empty small">
              <h2>{done === "open" ? "Nothing to decide" : "Nothing decided yet"}</h2>
              <p>Reports from players show up here, one entry per post</p>
            </div>
          ) : (
            <ul className="cases">
              {cases.map((one) => (
                <CaseRow key={`${one.type} ${one.id}`} one={one} done={done === "done"} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </div>
  );
}

function CaseRow({ one, done }: { one: Case; done: boolean }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [hiding, setHiding] = useState(false);
  const game = one.gameSlug ? getGameBySlug(one.gameSlug) : undefined;
  const player = one.type === "PLAYER";
  async function settle(decision: "HIDE" | "SHOW" | "KEEP", reason = "") {
    await adminApi.settle(one, decision, reason);
    await queryClient.invalidateQueries({ queryKey: ["admin"] });
    notify.success(
      decision === "HIDE"
        ? player
          ? "Profile cleared"
          : "Hidden. The author was told why"
        : decision === "SHOW"
          ? "Everyone can see it again"
          : "Kept, reports closed",
    );
  }
  return (
    <li>
      <header>
        <h3>
          {WHAT[one.type]}
          {one.author && ` by ${one.author}`}
        </h3>
        <p className="meta">
          {game && (
            <Link to="/games/$slug" params={{ slug: game.slug }}>
              {game.title}
            </Link>
          )}
          {one.type === "THREAD" && (
            <Link to="/community/$id" params={{ id: String(one.id) }}>
              Open the discussion
            </Link>
          )}
          {player && one.author && (
            <Link to="/players/$username" params={{ username: one.author }}>
              Open the profile
            </Link>
          )}
          {one.hidden && <span>Hidden</span>}
        </p>
      </header>
      <blockquote>{one.gone ? "Deleted by its author" : one.text?.trim() || "Empty"}</blockquote>
      <ul className="said">
        {one.reports.map((report, i) => (
          <li key={i}>
            <b>{REPORT_REASONS.find((r) => r.value === report.reason)?.label ?? report.reason}</b>
            {report.details && ` “${report.details}”`}
            <span className="meta">
              {" "}
              {report.by ?? "Deleted player"}, {showAgo(report.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      {done && one.handledBy && (
        <p className="meta">
          Decided by {one.handledBy}
          {one.resolution && `: ${one.resolution}`}
        </p>
      )}
      {!one.gone && (
        <div className="btns">
          {!one.hidden && !(done && player) && (
            <button type="button" className="btn sm danger" onClick={() => setHiding(true)}>
              {player ? "Clear the profile" : "Hide it"}
            </button>
          )}
          {one.hidden && (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => void settle("SHOW").catch(fail)}
            >
              Show it again
            </button>
          )}
          {!done && (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => void settle("KEEP").catch(fail)}
            >
              Nothing wrong with it
            </button>
          )}
        </div>
      )}
      {hiding && (
        <TextSheet
          title={player ? `Clear the profile of ${one.author}` : "Hide this for everyone"}
          label="Reason"
          action={player ? "Clear it" : "Hide it"}
          danger
          onText={(reason) => settle("HIDE", reason)}
          onClose={() => setHiding(false)}
        >
          <p>
            {player
              ? "Deletes the shown name, bio and pictures. The author reads your reason."
              : "The author reads your reason. You can show it again later."}
          </p>
        </TextSheet>
      )}
    </li>
  );
}
