/** The browse-only site (scripts/pages.config.js), which has no server behind it. */
export const PREVIEW = import.meta.env["VITE_PREVIEW"] === "1";

export const PREVIEW_MESSAGE =
  "This is a preview. Accounts, reviews and messages are switched off here.";

/** Where the API lives. Empty: the same address as the site. Set VITE_API_ORIGIN to change it. */
export const API_ORIGIN = String(import.meta.env["VITE_API_ORIGIN"] ?? "").replace(/\/$/, "");
