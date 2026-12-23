import { Ellipsis, Flag, Pencil, ThumbsDown, ThumbsUp, Trash2, UserX, VolumeX } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { useFailure, useSession } from "@/hooks/use-account";
import { useNeedsLogin, usePeopleAction } from "@/hooks/use-people";
import {
  REPORT_REASONS,
  communityApi,
  type Player,
  type PostType,
  type Received,
} from "@/lib/community";
import { notify } from "@/lib/notify";

/** Text that may give something away stays covered until the reader wants it. */
export function Spoilable({ spoilers, children }: { spoilers: boolean; children: string }) {
  const [shown, setShown] = useState(false);
  if (!spoilers || shown) return <p className="rev-body">{children}</p>;
  return (
    <button type="button" className="spoiler" onClick={() => setShown(true)}>
      <TriangleAlert aria-hidden="true" />
      This one has spoilers. Show it anyway
    </button>
  );
}

/** Like and dislike. One answer per player; the same button takes it back. */
export function Reactions({
  type,
  id,
  mine,
  received,
}: {
  type: PostType;
  id: number;
  mine: boolean;
  received: Received;
}) {
  const [now, setNow] = useState(received);
  const [seen, setSeen] = useState(received);
  const fail = useFailure();
  const needsLogin = useNeedsLogin();
  // Newer numbers from the server win over what this button last heard.
  if (seen !== received) {
    setSeen(received);
    setNow(received);
  }
  const react = async (liked: boolean) => {
    if (needsLogin()) return;
    const before = now;
    const next = now.liked === liked ? null : liked;
    setNow({
      likes: now.likes + Number(next === true) - Number(now.liked === true),
      dislikes: now.dislikes + Number(next === false) - Number(now.liked === false),
      liked: next,
    });
    try {
      setNow(await communityApi.react(type, id, next));
    } catch (err) {
      setNow(before);
      fail(err);
    }
  };
  return (
    <>
      <button
        type="button"
        className="chip"
        aria-pressed={now.liked === true}
        aria-label={`Like, ${now.likes} so far`}
        disabled={mine}
        onClick={() => void react(true)}
      >
        <ThumbsUp aria-hidden="true" />
        {now.likes}
      </button>
      <button
        type="button"
        className="chip"
        aria-pressed={now.liked === false}
        aria-label={`Dislike, ${now.dislikes} so far`}
        disabled={mine}
        onClick={() => void react(false)}
      >
        <ThumbsDown aria-hidden="true" />
        {now.dislikes}
      </button>
    </>
  );
}

/** Change and delete for the author; report, mute and block for everybody else. */
export function PostMenu({
  type,
  target,
  what,
  mine,
  player,
  onEdit,
  onDeleted,
}: {
  type: PostType | "PLAYER" | "LISTING";
  target: string;
  /** "review", "reply" and so on, for the labels. */
  what: string;
  mine: boolean;
  player: Player | null;
  onEdit?: () => void;
  onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<"report" | "delete" | "block" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { user } = useSession();
  const { act } = usePeopleAction();
  const needsLogin = useNeedsLogin();
  const fail = useFailure();

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  if (mine && !onEdit && !onDeleted) return null;
  const other = player && player.username !== user?.username ? player.username : null;
  const choose = (next: typeof sheet) => {
    setOpen(false);
    if (next === "delete" || !needsLogin()) setSheet(next);
  };
  const items: { icon: ReactNode; label: string; onClick: () => void }[] = mine
    ? [
        ...(onEdit
          ? [
              {
                icon: <Pencil aria-hidden="true" />,
                label: `Change your ${what}`,
                onClick: () => {
                  setOpen(false);
                  onEdit();
                },
              },
            ]
          : []),
        ...(onDeleted
          ? [
              {
                icon: <Trash2 aria-hidden="true" />,
                label: `Delete your ${what}`,
                onClick: () => choose("delete"),
              },
            ]
          : []),
      ]
    : [
        {
          icon: <Flag aria-hidden="true" />,
          label: `Report this ${what}`,
          onClick: () => choose("report"),
        },
        ...(other
          ? [
              {
                icon: <VolumeX aria-hidden="true" />,
                label: `Mute ${other}`,
                onClick: () => {
                  setOpen(false);
                  if (!needsLogin()) void act(other, "mute");
                },
              },
              {
                icon: <UserX aria-hidden="true" />,
                label: `Block ${other}`,
                onClick: () => choose("block"),
              },
            ]
          : []),
      ];

  return (
    <div className="more-menu" ref={box}>
      <button
        ref={button}
        type="button"
        className="icon-btn sm"
        aria-label={`More for this ${what}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis aria-hidden="true" />
      </button>
      {open && (
        <ul id={id}>
          {items.map((item) => (
            <li key={item.label}>
              <button type="button" onClick={item.onClick}>
                {item.icon}
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {sheet === "report" && (
        <ReportSheet type={type} target={target} what={what} onClose={() => setSheet(null)} />
      )}
      {sheet === "delete" && (
        <Ask
          title={`Delete your ${what}?`}
          text="Nobody will see it anymore, and it can't be brought back."
          action="Delete it"
          onYes={async () => {
            try {
              await communityApi.deletePost(type as PostType, Number(target));
              notify.success("Deleted");
              onDeleted?.();
            } catch (err) {
              fail(err);
            }
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "block" && other && (
        <Ask
          title={`Block ${other}?`}
          text="You won't see each other's profile, posts or activity, and you stop being friends or following each other. They aren't told. You can take it back under Community, People."
          action="Block"
          onYes={() => act(other, "block")}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

/** A last question before something that can't be undone. */
export function Ask({
  title,
  text,
  action,
  onYes,
  onClose,
}: {
  title: string;
  text: string;
  action: string;
  onYes: () => unknown;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <>
          <p>{text}</p>
          <div className="form-end">
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                close();
                void onYes();
              }}
            >
              {action}
            </button>
            <button type="button" className="btn ghost" onClick={close}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function ReportSheet({
  type,
  target,
  what,
  onClose,
}: {
  type: PostType | "PLAYER" | "LISTING";
  target: string;
  what: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title={`Report this ${what}`} onClose={onClose}>
      {(close) => (
        <form
          className="form one"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!reason) {
              setError("Say what's wrong with it");
              return;
            }
            setBusy(true);
            communityApi.report(type, target, reason, details).then(
              ({ message }) => {
                notify.success(message);
                close();
              },
              (err: unknown) => {
                setError(err instanceof Error ? err.message : "That didn't work.");
                setBusy(false);
              },
            );
          }}
        >
          <fieldset className="fld">
            <legend>What&apos;s wrong with it</legend>
            {REPORT_REASONS.map(({ value, label }) => (
              <label key={value} className="chk">
                <input
                  type="radio"
                  name="reason"
                  checked={reason === value}
                  onChange={() => {
                    setReason(value);
                    setError(null);
                  }}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="fld">
            <span>Anything a moderator should know</span>
            <textarea
              rows={3}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="form-end">
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
              Send the report
            </button>
            <p className="meta">They won&apos;t know it was you</p>
          </div>
        </form>
      )}
    </Sheet>
  );
}
