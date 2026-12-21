import { ArrowLeft, ArrowRight, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { gsap, useMotion } from "@/motion/core";
import { motionOn } from "@/motion/prefs";

/**
 * Full-screen screenshots. The picture grows out of the thumbnail it was opened from (`from`);
 * arrow keys, buttons and swipes move along, Escape or the backdrop closes it.
 */
export function Lightbox({
  title,
  urls,
  start,
  from,
  onClose,
}: {
  title: string;
  urls: string[];
  start: number;
  from: DOMRect;
  onClose: (index: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const swipe = useRef(0);
  const direction = useRef(0);
  const [index, setIndex] = useState(start);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  function go(step: number) {
    direction.current = step;
    setIndex((i) => (i + step + urls.length) % urls.length);
  }

  useMotion(stage, () => {
    const img = stage.current!.querySelector("img")!;
    if (direction.current) {
      const shut = direction.current > 0 ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)";
      gsap.fromTo(
        img,
        { clipPath: shut, xPercent: 6 * direction.current },
        { clipPath: "inset(0% 0% 0% 0%)", xPercent: 0, duration: 0.7 },
      );
      return;
    }
    // The dialog opens in the parent's effect, so measure on the next frame.
    gsap.set(img, { autoAlpha: 0 });
    gsap.delayedCall(0, () => {
      const to = img.getBoundingClientRect();
      gsap.fromTo(
        img,
        {
          autoAlpha: 1,
          x: from.left + from.width / 2 - (to.left + to.width / 2),
          y: from.top + from.height / 2 - (to.top + to.height / 2),
          scale: from.width / to.width,
        },
        { x: 0, y: 0, scale: 1, duration: 0.8 },
      );
    });
  }, [index]);

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      aria-label={`${title} screenshots`}
      onClose={() => onClose(index)}
      onClick={(e) => {
        if (e.target === e.currentTarget || e.target === stage.current) dialog.current?.close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
      onTouchStart={(e) => {
        swipe.current = e.touches[0]?.clientX ?? 0;
      }}
      onTouchEnd={(e) => {
        const moved = (e.changedTouches[0]?.clientX ?? 0) - swipe.current;
        if (Math.abs(moved) > 48) go(moved < 0 ? 1 : -1);
      }}
    >
      <div ref={stage} className={motionOn ? "lightbox-stage grow" : "lightbox-stage"}>
        <img key={index} src={urls[index]} alt={`${title} screenshot ${index + 1}`} />
      </div>
      <div className="lightbox-bar">
        <p className="meta" aria-live="polite">
          {index + 1} of {urls.length}
        </p>
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous screenshot"
          onClick={() => go(-1)}
        >
          <ArrowLeft aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next screenshot"
          onClick={() => go(1)}
        >
          <ArrowRight aria-hidden="true" />
        </button>
        <a
          className="icon-btn"
          href={urls[index]}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open the image in a new tab"
        >
          <ExternalLink aria-hidden="true" />
        </a>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </dialog>
  );
}
