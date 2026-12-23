import { useId, useState, type FormEvent } from "react";
import { Sheet } from "@/components/Sheet";
import { usePc } from "@/hooks/use-pc";
import { EMPTY_PC, OS_OPTIONS, PART_NAMES, type Pc } from "@/lib/hardware";

/** Asks what is in the player's PC. Nothing is scanned: they type it, or pick from the list. */
export function PcForm({ onClose }: { onClose: () => void }) {
  const { pc, save, inAccount, hasAccount } = usePc();
  const [draft, setDraft] = useState<Pc>(pc ?? EMPTY_PC);
  const [keep, setKeep] = useState(inAccount || !hasAccount);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const set = (change: Partial<Pc>) => setDraft({ ...draft, ...change });
  const number = (text: string) => (/^\d{1,5}$/.test(text) ? Number(text) : null);

  return (
    <Sheet title="Your PC" onClose={onClose}>
      {(close) => {
        async function submit(e: FormEvent) {
          e.preventDefault();
          setBusy(true);
          const saved = await save(draft, keep);
          setBusy(false);
          if (saved) close();
        }
        return (
          <form className="form" onSubmit={submit}>
            <label className="fld wide">
              <span>System</span>
              <select value={draft.os} onChange={(e) => set({ os: e.target.value })}>
                <option value="">Not sure</option>
                {OS_OPTIONS.map((os) => (
                  <option key={os}>{os}</option>
                ))}
              </select>
            </label>
            <label className="fld wide">
              <span>Processor</span>
              <input
                list={`${id}-cpu`}
                value={draft.cpu}
                maxLength={100}
                autoComplete="off"
                placeholder="Core i5-8400"
                onChange={(e) => set({ cpu: e.target.value })}
              />
            </label>
            <label className="fld wide">
              <span>Graphics card</span>
              <input
                list={`${id}-gpu`}
                value={draft.gpu}
                maxLength={100}
                autoComplete="off"
                placeholder="GeForce GTX 1060"
                onChange={(e) => set({ gpu: e.target.value })}
              />
            </label>
            <label className="fld">
              <span>Memory, in GB</span>
              <input
                inputMode="numeric"
                value={draft.ramGb ?? ""}
                onChange={(e) => set({ ramGb: number(e.target.value) })}
              />
            </label>
            <label className="fld">
              <span>Graphics memory, in GB</span>
              <input
                inputMode="numeric"
                value={draft.vramGb ?? ""}
                onChange={(e) => set({ vramGb: number(e.target.value) })}
              />
            </label>
            <label className="fld wide">
              <span>Free space, in GB</span>
              <input
                inputMode="numeric"
                value={draft.storageGb ?? ""}
                onChange={(e) => set({ storageGb: number(e.target.value) })}
              />
            </label>
            <p className="meta wide">
              On Windows, Task Manager lists all of this under Performance. Leave out what you
              don&apos;t know
            </p>
            <label className="chk wide">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              {hasAccount
                ? "Keep it in my account. Only I can see it"
                : "Remember it in this browser"}
            </label>
            <div className="form-end wide">
              <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
                Check my PC
              </button>
              <button type="button" className="btn ghost" onClick={close}>
                Cancel
              </button>
            </div>
            <datalist id={`${id}-cpu`}>
              {PART_NAMES.cpu.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <datalist id={`${id}-gpu`}>
              {PART_NAMES.gpu.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </form>
        );
      }}
    </Sheet>
  );
}
