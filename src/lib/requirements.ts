export interface RequirementRow {
  label: string;
  min: string;
  rec: string;
}

/**
 * Pairs up the "Processor: ..." lines of the minimum and recommended lists so they can be read
 * side by side. Lines without a label ("Requires a 64-bit processor") go under "Notes".
 */
export function compareRequirements(min: string[], rec: string[]): RequirementRow[] {
  const rows = new Map<string, RequirementRow>();
  for (const [side, lines] of [["min", min] as const, ["rec", rec] as const]) {
    for (const line of lines) {
      const match = /^([^:]{2,24}):\s*(.+)$/s.exec(line);
      const label = match?.[1]?.trim() ?? "Notes";
      const text = match?.[2]?.trim() ?? line;
      const row = rows.get(label) ?? { label, min: "", rec: "" };
      row[side] = row[side] ? `${row[side]}. ${text}` : text;
      rows.set(label, row);
    }
  }
  const all = [...rows.values()];
  return [...all.filter((r) => r.label !== "Notes"), ...all.filter((r) => r.label === "Notes")];
}
