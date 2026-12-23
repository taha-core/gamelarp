import { useEffect, useId, useRef, type ReactNode } from "react";

/** A dialog in the page's own style. Escape, a click beside it and `close` all end it. */
export function Sheet({
  title,
  className,
  onClose,
  children,
}: {
  title: string;
  className?: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  // No cleanup: an open dialog that leaves the page leaves the top layer with it. Calling
  // close() here would fire "close" again when StrictMode re-runs this effect in development.
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className={className ? `sheet ${className}` : "sheet"}
      aria-labelledby={id}
      onClose={onClose}
    >
      <h2 id={id}>{title}</h2>
      {children(() => ref.current?.close())}
    </dialog>
  );
}
