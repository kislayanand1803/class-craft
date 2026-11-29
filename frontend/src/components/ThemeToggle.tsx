import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyTheme, getStoredTheme, type Theme } from "../lib/theme";

export default function ThemeToggle({
  variant = "row",
}: {
  variant?: "row" | "icon";
}) {
  const [theme, setTheme] = useState<Theme>(getStoredTheme);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    applyTheme(next, true);
    setTheme(next);
  };

  const icon = (
    <span className="relative w-4 h-4 inline-block">
      <Sun
        className={`w-4 h-4 absolute inset-0 text-amber-400 transition-all duration-500 ${
          theme === "dark"
            ? "opacity-100 rotate-0 scale-100"
            : "opacity-0 rotate-90 scale-50"
        }`}
      />
      <Moon
        className={`w-4 h-4 absolute inset-0 text-brand transition-all duration-500 ${
          theme === "light"
            ? "opacity-100 rotate-0 scale-100"
            : "opacity-0 -rotate-90 scale-50"
        }`}
      />
    </span>
  );

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label={
          theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
        }
        title={theme === "dark" ? "Light mode" : "Dark mode"}
        className="btn btn-soft !p-2.5 !rounded-xl"
      >
        {icon}
      </button>
    );
  }

  return (
    <button type="button" onClick={toggle} className="nav-link !py-2">
      {icon}
      {theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
    </button>
  );
}
