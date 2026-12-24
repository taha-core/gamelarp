import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * One choice out of a few, with a marker that slides to the chosen one. The first option is the
 * default: the marker stays quiet on it and only turns solid once something has been picked.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: ReactNode; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const place = () => {
      const on = row.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!on) return;
      row.style.setProperty("--at", `${on.offsetLeft}px`);
      row.style.setProperty("--w", `${on.offsetWidth}px`);
    };
    place();
    // The choice can also be made elsewhere, for one that is scrolled out of the row.
    const on = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on) {
      const end = on.offsetLeft + on.offsetWidth - row.clientWidth;
      if (row.scrollLeft > on.offsetLeft || row.scrollLeft < end) row.scrollLeft = on.offsetLeft;
    }
    const observer = new ResizeObserver(place);
    observer.observe(row);
    // It gets wider or narrower when the site's own font arrives; the row doesn't.
    if (on) observer.observe(on);
    return () => observer.disconnect();
  }, [value, options.length]);

  return (
    <div
      className={value === options[0]?.value ? "seg rest" : "seg"}
      role="group"
      aria-label={label}
      ref={ref}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={(e) => {
            onChange(option.value);
            e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
          }}
        >
          {option.label}
          {option.count !== undefined && <span className="n">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}
