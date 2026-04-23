"use client";

import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

const STORAGE_KEY = "suredeal-theme";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.setAttribute("data-theme", theme);
}

export function ThemeToggle() {
  function toggleTheme() {
    const isDark = document.documentElement.classList.contains("dark");
    const next: Theme = isDark ? "light" : "dark";
    window.localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="fixed bottom-5 left-5 z-[120] inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#C4C9AF]/50 dark:border-[#2A3550] bg-white dark:bg-[#121a2f]/85 text-[#191C18] dark:text-[#EFF2EB] shadow-lg backdrop-blur-xl transition-transform hover:scale-105"
      aria-label="Toggle theme"
      title="Toggle theme"
    >
      <Sun className="hidden h-5 w-5 dark:block" />
      <Moon className="h-5 w-5 dark:hidden" />
    </button>
  );
}

