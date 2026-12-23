import { useRef } from "react";
import { notify } from "@/lib/notify";

/** A button that picks a picture from the computer. */
export function Upload({
  label,
  busy,
  onFile,
}: {
  label: string;
  busy: boolean;
  onFile: (file: File) => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="btn sm ghost"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        aria-label={label}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // So that the same file can be picked again after an error.
          e.target.value = "";
          if (!file) return;
          if (file.size > 8 * 1024 * 1024) {
            notify.error("That file is too large. The limit is 8 MB");
          } else void onFile(file);
        }}
      />
    </>
  );
}
