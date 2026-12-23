import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import { useFailure } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { api } from "@/lib/api";
import { today } from "@/lib/days";
import { saveFile } from "@/lib/download";
import {
  importLibrary,
  type ImportOutcome,
  type ImportPolicy,
  type ImportReport,
} from "@/lib/shelf";

const MAX_BYTES = 2_000_000;

const SAMPLE = `slug,title,status,hours,completion,completed_on,favourite,wishlist,owned,tags,notes
hades,Hades,COMPLETED,45,FULL,2025-03-14,yes,,yes,Roguelikes; Short runs,Heat 16 with the bow
stray,Stray,PLAN_TO_PLAY,,,,,yes,no,,
,Elden Ring,CURRENTLY_PLAYING,60,,,,,yes,,Matched by its title
`;

const POLICIES: { value: ImportPolicy; label: string; about: string }[] = [
  {
    value: "MERGE",
    label: "Fill in what is missing",
    about: "Your own status, hours and notes stay as they are",
  },
  { value: "SKIP", label: "Only add new games", about: "Games you already have are left alone" },
  {
    value: "OVERWRITE",
    label: "Use the file's values",
    about: "Status, hours, notes and marks in the file replace yours",
  },
];

const OUTCOMES: Record<ImportOutcome, string> = {
  ADDED: "added",
  UPDATED: "changed",
  UNCHANGED: "already the same",
  SKIPPED: "left out",
  CHOOSE: "need a choice",
  FAILED: "with a problem",
};

interface Picked {
  name: string;
  format: "csv" | "json";
  content: string;
}

export default function FilesTab() {
  const connections = useFeature("connections");
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [file, setFile] = useState<Picked | null>(null);
  const [policy, setPolicy] = useState<ImportPolicy>("MERGE");
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(
    preview: boolean,
    change: Partial<{ file: Picked; policy: ImportPolicy; choices: Record<number, string> }> = {},
  ) {
    const input = change.file ?? file;
    if (!input) return;
    setBusy(true);
    setError(null);
    try {
      const { format, content } = input;
      setReport(
        await importLibrary({
          format,
          content,
          policy: change.policy ?? policy,
          choices: change.choices ?? choices,
          preview,
        }),
      );
      if (!preview) {
        await queryClient.invalidateQueries({ queryKey: ["library"] });
        await queryClient.invalidateQueries({ queryKey: ["shelf"] });
        void queryClient.invalidateQueries({ queryKey: ["overview"] });
      }
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : "That file could not be read");
    }
    setBusy(false);
  }

  async function read(picked: File | undefined) {
    setReport(null);
    setChoices({});
    setFile(null);
    if (!picked) return;
    if (picked.size > MAX_BYTES) {
      setError("That file is too big. The limit is 2 MB");
      return;
    }
    const format = picked.name.toLowerCase().endsWith(".json") ? "json" : "csv";
    const next: Picked = { name: picked.name, format, content: await picked.text() };
    setFile(next);
    await run(true, { file: next, choices: {} });
  }

  async function download(format: "csv" | "json") {
    try {
      const content = await api<string>(`/me/library-file?format=${format}`, { text: true });
      saveFile(`gamelarp-library-${today()}.${format}`, content, `text/${format}`);
    } catch (err) {
      fail(err);
    }
  }

  const counts = Object.entries(report?.summary ?? {}) as [ImportOutcome, number][];
  const changes = (report?.summary.ADDED ?? 0) + (report?.summary.UPDATED ?? 0);
  const problems = report?.rows.filter((r) => r.outcome === "CHOOSE" || r.message) ?? [];

  return (
    <div className="stack">
      <section className="stack-s" aria-labelledby="export-title">
        <h2 id="export-title" className="quiet-head">
          Take your library with you
        </h2>
        <p className="lead">
          The file holds your notes, so keep it to yourself. JSON has everything, with sessions and
          collections. CSV opens in a spreadsheet
        </p>
        <div className="btns">
          <button type="button" className="btn" onClick={() => void download("json")}>
            <Download aria-hidden="true" />
            Download JSON
          </button>
          <button type="button" className="btn ghost" onClick={() => void download("csv")}>
            <Download aria-hidden="true" />
            Download CSV
          </button>
        </div>
      </section>
      <section className="stack-s" aria-labelledby="import-title">
        <h2 id="import-title" className="quiet-head">
          Bring a list in
        </h2>
        <p className="lead">
          A GameLarp file, or any CSV with a <code>title</code> or <code>slug</code> column. You see
          what would happen before anything is saved
          {connections && (
            <>
              . For games on Steam,{" "}
              <Link className="text-link" to="/account" search={{ view: "connections" }}>
                connect your account
              </Link>{" "}
              instead
            </>
          )}
        </p>
        <button
          type="button"
          className="btn sm ghost fit-content"
          onClick={() => saveFile("gamelarp-sample.csv", SAMPLE, "text/csv")}
        >
          Download a sample file
        </button>
        <fieldset className="radio-list">
          <legend>For games you already have</legend>
          {POLICIES.map((p) => (
            <label key={p.value}>
              <input
                type="radio"
                name="policy"
                checked={policy === p.value}
                onChange={() => {
                  setPolicy(p.value);
                  void run(true, { policy: p.value });
                }}
              />
              <span>
                <b>{p.label}</b>
                {p.about}
              </span>
            </label>
          ))}
        </fieldset>
        <label className="fld">
          <span>File, up to 2 MB</span>
          <input
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={(e) => void read(e.target.files?.[0])}
          />
        </label>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {report && (
          <div className="import-report" role="status">
            <h3>{report.preview ? `This would happen with ${file?.name}` : "Done"}</h3>
            <p>
              {counts.length
                ? counts.map(([outcome, n]) => `${n} ${OUTCOMES[outcome]}`).join(", ")
                : "The file has no games"}
            </p>
            {problems.length > 0 && (
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="sr-only">Rows to look at</caption>
                  <thead>
                    <tr>
                      <th scope="col">Row</th>
                      <th scope="col">In the file</th>
                      <th scope="col">What to do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {problems.map((row) => (
                      <tr key={row.row}>
                        <td>{row.row}</td>
                        <td>{row.title}</td>
                        <td>
                          {row.candidates.length > 0 && report.preview ? (
                            <select
                              aria-label={`Which game is ${row.title}`}
                              value={choices[row.row] ?? "?"}
                              onChange={(e) => {
                                const next = { ...choices, [row.row]: e.target.value };
                                setChoices(next);
                                void run(true, { choices: next });
                              }}
                            >
                              <option value="?" disabled>
                                Which game is this?
                              </option>
                              {row.candidates.map((c) => (
                                <option key={c.slug} value={c.slug}>
                                  {c.title}
                                </option>
                              ))}
                              <option value="">None of these, leave it out</option>
                            </select>
                          ) : (
                            row.message
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {report.preview && (
              <button
                type="button"
                className="btn"
                disabled={busy || changes === 0}
                aria-busy={busy}
                onClick={() => void run(false)}
              >
                {changes === 0 ? "Nothing to import" : `Import ${changes} games`}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
