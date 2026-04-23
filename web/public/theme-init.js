(function bootstrapTheme() {
  try {
    var key = "suredeal-theme";
    var stored = window.localStorage.getItem(key);
    var prefersDark =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme =
      stored === "light" || stored === "dark"
        ? stored
        : prefersDark
          ? "dark"
          : "light";
    var root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.setAttribute("data-theme", theme);
  } catch {
    // Ignore theme bootstrap errors to avoid blocking page render.
  }
})();
