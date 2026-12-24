// Runs before the page is drawn, so it never flashes in the wrong colours. It is its own file
// because the server's Content-Security-Policy blocks inline scripts. See src/lib/theme.ts.
(function () {
  var dark = ["dark", "black", "neon", "gold", "ember", "sunset", "ocean", "toxic"];
  var light = ["light", "white", "sakura", "mint"];
  var look = null;
  try {
    look = localStorage.getItem("gamelarp.theme");
  } catch {
    // Storage is blocked: follow the system.
  }
  if (!dark.includes(look) && !light.includes(look)) {
    look = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.documentElement.dataset.look = look;
  document.documentElement.dataset.theme = light.includes(look) ? "light" : "dark";
})();
