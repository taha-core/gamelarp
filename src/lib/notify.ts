import { getGameBySlug } from "@/data/catalog";

// Toasts only appear after the visitor does something, so the toast library (sonner) is imported
// on first use instead of shipping with every page. It is the same module instance the lazy
// <Toaster /> in __root.tsx renders, so toasts show up there as usual.
function sonner() {
  // An open dialog covers the whole page, toasts included, so they join it in the top layer.
  const toasts = document.getElementById("toasts");
  if (document.querySelector("dialog[open]") && toasts?.showPopover) {
    if (toasts.matches(":popover-open")) toasts.hidePopover();
    toasts.showPopover();
  }
  return import("sonner");
}

export const notify = {
  success(message: string) {
    void sonner().then(({ toast }) => toast.success(message));
  },
  error(message: string) {
    void sonner().then(({ toast }) => toast.error(message));
  },
  /** A library change, shown with the game's cover. */
  saved(gameSlug: string, what: string, status: string) {
    const game = getGameBySlug(gameSlug);
    void Promise.all([sonner(), import("@/components/SavedToast")]).then(
      ([{ toast }, { SavedToast }]) =>
        toast.custom(() => SavedToast({ game, what, status }), { duration: 3200 }),
    );
  },
  /** A toast with one button, such as "Undo". */
  action(message: string, label: string, onClick: () => void) {
    void sonner().then(({ toast }) =>
      toast(message, { action: { label, onClick }, duration: 6000 }),
    );
  },
};
