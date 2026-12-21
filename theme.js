// Runs before the page is drawn, so it never flashes in the wrong colours. It is its own file
// because the server's Content-Security-Policy blocks inline scripts. See src/lib/theme.ts.
(function () {
  var theme = null;
  try {
    theme = localStorage.getItem("gamelarp.theme");
  } catch {
    // Storage is blocked: follow the system.
  }
  if (theme !== "light" && theme !== "dark") {
    theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.documentElement.dataset.theme = theme;
})();
