export type Theme = "dark" | "light";
const KEY = "timetable_theme";

export function getStoredTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* storage blocked */
  }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export function applyTheme(theme: Theme, animate = false) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add("theme-anim");
    window.setTimeout(() => root.classList.remove("theme-anim"), 450);
  }
  root.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* ignore */
  }
}

// Runs once when any page imports this module, so every route is themed
// before first paint (login, student view, faculty, admin).
if (typeof document !== "undefined") {
  document.documentElement.setAttribute("data-theme", getStoredTheme());
}
