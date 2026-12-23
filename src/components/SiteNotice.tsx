import { X } from "lucide-react";
import { useState } from "react";
import { overlay } from "@/data/overlay";

const KEY = "gamelarp.notice";

function closedBefore(id: number) {
  try {
    return localStorage.getItem(KEY) === String(id);
  } catch {
    return false;
  }
}

/** A notice from the people who run the site. Closed once, it stays closed in this browser. */
export function SiteNotice() {
  const notice = overlay.announcement;
  const [open, setOpen] = useState(() => notice !== null && !closedBefore(notice.id));
  if (!notice || !open) return null;
  return (
    <aside className="site-notice" aria-label="Notice">
      {notice.link ? <a href={notice.link}>{notice.text}</a> : <p>{notice.text}</p>}
      <button
        type="button"
        className="icon-btn sm"
        aria-label="Close the notice"
        onClick={() => {
          setOpen(false);
          try {
            localStorage.setItem(KEY, String(notice.id));
          } catch {
            // Private windows may refuse; it comes back on the next visit then.
          }
        }}
      >
        <X aria-hidden="true" />
      </button>
    </aside>
  );
}
