import { useState } from "react";
import { PcForm } from "@/components/library/PcForm";
import { MODE_LABELS, PLATFORMS, PLATFORM_LABELS, type PlayMode } from "@/data/facts";
import { TIME_BANDS, publishers, studios, years } from "@/lib/filters";
import type { Pc } from "@/lib/hardware";
import { countryName, type AllPrices } from "@/lib/prices";
import type { LibrarySearch, LibrarySort, TimeBand } from "@/lib/library-search";

const EXTRA_SORTS: { value: LibrarySort; label: string }[] = [
  { value: "featured", label: "As picked above" },
  { value: "time", label: "Shortest first" },
  { value: "rating", label: "Best reviewed here" },
  { value: "price", label: "Cheapest first" },
];

/** The filters fewer people need, under the two rows everybody uses. */
export function FilterPanel({
  search,
  onChange,
  rated,
  pc,
  prices,
}: {
  search: LibrarySearch;
  onChange: (patch: Partial<LibrarySearch>) => void;
  rated: boolean;
  pc: Pc | null;
  /** Undefined where there are no prices to go by. */
  prices: AllPrices | undefined;
}) {
  const [asking, setAsking] = useState(false);
  const extra = EXTRA_SORTS.some((s) => s.value === search.sort) ? search.sort : "featured";
  return (
    <div className="panel" role="group" aria-label="More filters">
      <Pick
        label="Platform"
        any="Any platform"
        value={search.platform}
        options={PLATFORMS.map((p) => [p, PLATFORM_LABELS[p]])}
        onPick={(platform) => onChange({ platform })}
      />
      <Pick
        label="Ways to play"
        any="Any way"
        value={search.mode}
        options={Object.entries(MODE_LABELS) as [PlayMode, string][]}
        onPick={(mode) => onChange({ mode })}
      />
      <Pick
        label="Time to finish"
        any="Any length"
        value={search.time}
        options={Object.entries(TIME_BANDS).map(([key, band]) => [key as TimeBand, band.label])}
        onPick={(time) => onChange({ time })}
      />
      <Pick
        label="From year"
        any="Any year"
        value={search.from && String(search.from)}
        options={years().map((y) => [String(y), String(y)])}
        onPick={(y) => onChange({ from: y ? Number(y) : undefined })}
      />
      <Pick
        label="To year"
        any="Any year"
        value={search.to && String(search.to)}
        options={years().map((y) => [String(y), String(y)])}
        onPick={(y) => onChange({ to: y ? Number(y) : undefined })}
      />
      <Pick
        label="Studio"
        any="Any studio"
        value={search.studio}
        options={studios().map(([name, n]) => [name, n > 1 ? `${name} (${n})` : name])}
        onPick={(studio) => onChange({ studio })}
      />
      <Pick
        label="Publisher"
        any="Any publisher"
        value={search.publisher}
        options={publishers().map(([name, n]) => [name, n > 1 ? `${name} (${n})` : name])}
        onPick={(publisher) => onChange({ publisher })}
      />
      {rated && (
        <Pick
          label="Reviews here"
          any="Any rating"
          value={search.rating && String(search.rating)}
          options={["4", "3", "2"].map((n) => [n, `${n} stars and up`])}
          onPick={(n) => onChange({ rating: n ? Number(n) : undefined })}
        />
      )}
      {prices && (
        <Pick
          label={`Price in ${countryName(prices.region)}`}
          any="Any price"
          value={search.price}
          options={[
            ["sale", "On sale"],
            ["free", "Free right now"],
          ]}
          onPick={(price) => onChange({ price })}
        />
      )}
      <label className="fld">
        <span>My PC</span>
        <select
          value={search.pc ?? ""}
          onChange={(e) => {
            const value = e.target.value;
            if (value === "edit" || (value && !pc)) setAsking(true);
            if (value !== "edit") onChange({ pc: (value || undefined) as LibrarySearch["pc"] });
          }}
        >
          <option value="">Any PC</option>
          <option value="min">Meets the minimum</option>
          <option value="rec">Meets the recommended</option>
          <option value="edit">{pc ? "Change my PC" : "Fill in my PC"}</option>
        </select>
      </label>
      <Pick
        label="More ways to sort"
        value={extra}
        options={EXTRA_SORTS.filter(
          (s) => (s.value !== "rating" || rated) && (s.value !== "price" || prices),
        ).map((s) => [s.value, s.label])}
        onPick={(sort) => onChange({ sort: sort ?? "featured" })}
      />
      <div className="panel-checks">
        <label className="chk">
          <input
            type="checkbox"
            checked={search.pad ?? false}
            onChange={(e) => onChange({ pad: e.target.checked || undefined })}
          />
          Full controller support
        </label>
        <label className="chk">
          <input
            type="checkbox"
            checked={search.cross ?? false}
            onChange={(e) => onChange({ cross: e.target.checked || undefined })}
          />
          Crossplay
        </label>
      </div>
      {asking && <PcForm onClose={() => setAsking(false)} />}
    </div>
  );
}

function Pick<T extends string>({
  label,
  any,
  value,
  options,
  onPick,
}: {
  label: string;
  any?: string;
  value: T | "" | 0 | undefined;
  options: [T, string][];
  onPick: (value: T | undefined) => void;
}) {
  return (
    <label className="fld">
      <span>{label}</span>
      <select value={value || ""} onChange={(e) => onPick((e.target.value || undefined) as T)}>
        {any && <option value="">{any}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
