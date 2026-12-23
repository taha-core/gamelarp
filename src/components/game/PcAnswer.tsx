import { Check, CircleHelp, Equal, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { PcForm } from "@/components/library/PcForm";
import type { Game } from "@/data/catalog";
import { usePc } from "@/hooks/use-pc";
import { checkPc, sumUp, type Answer, type PcCheck } from "@/lib/hardware";

const ICONS: Record<Answer, { icon: LucideIcon; label: string }> = {
  ok: { icon: Check, label: "Enough" },
  close: { icon: Equal, label: "Close" },
  short: { icon: X, label: "Not enough" },
  unknown: { icon: CircleHelp, label: "Can't tell" },
};

/** "Can my PC run it", under the table with what the game asks for. */
export default function PcAnswer({ game }: { game: Game }) {
  const { pc } = usePc();
  const [asking, setAsking] = useState(false);
  const min = pc && checkPc(pc, game.reqMin);
  const rec = pc && checkPc(pc, game.reqRec);
  return (
    <div className="pc">
      <div className="pc-head">
        <div>
          <h3>Can my PC run it</h3>
          {min ? (
            <>
              <p className={`pc-sum is-${min.answer}`}>{sumUp(min, "minimum")}</p>
              {rec && <p className={`pc-sum is-${rec.answer}`}>{sumUp(rec, "recommended")}</p>}
            </>
          ) : (
            <p className="lead">Tell us what is in it and we compare, part by part</p>
          )}
        </div>
        <button type="button" className="btn ghost" onClick={() => setAsking(true)}>
          {min ? "Change my PC" : "Check my PC"}
        </button>
      </div>
      {min && <Parts check={min} name="Against the minimum" />}
      {rec && <Parts check={rec} name="Against the recommended" />}
      {min && (
        <p className="meta">
          A comparison of lists, not a test. Parts are ranked by how fast games usually run on them,
          roughly, so this says nothing about frame rates
        </p>
      )}
      {asking && <PcForm onClose={() => setAsking(false)} />}
    </div>
  );
}

function Parts({ check, name }: { check: PcCheck; name: string }) {
  return (
    <details className="pc-parts" open={check.answer !== "ok"}>
      <summary>{name}</summary>
      <ul>
        {check.parts.map((part) => {
          const { icon: Icon, label } = ICONS[part.answer];
          return (
            <li key={part.part} className={`is-${part.answer}`}>
              <Icon aria-hidden="true" />
              <b>{part.part}</b>
              <span>
                {part.yours}
                <small>
                  <span className="sr-only">{label}. </span>
                  {part.why}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
