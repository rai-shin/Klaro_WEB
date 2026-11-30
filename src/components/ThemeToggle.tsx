
"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      const darkMode =
        document.documentElement.classList.contains("dark");

      setIsDark(darkMode);
    });
  }, []);

  function toggleTheme() {
    const nextTheme = !isDark;

    document.documentElement.classList.toggle(
      "dark",
      nextTheme
    );

    localStorage.setItem(
      "klaro-theme",
      nextTheme ? "dark" : "light"
    );

    setIsDark(nextTheme);
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        isDark
          ? "Switch to light mode"
          : "Switch to dark mode"
      }
      aria-pressed={isDark}
      title={
        isDark
          ? "Switch to light mode"
          : "Switch to dark mode"
      }
      className="
        relative
        h-9
        w-16
        shrink-0
        rounded-full
        border
        border-[#E3EBF5]
        bg-white
        p-1
        shadow-sm
        transition-colors
        duration-200
        hover:border-[#C5D8F5]
        focus-visible:outline-none
        focus-visible:ring-2
        focus-visible:ring-[#1E4FD8]
        focus-visible:ring-offset-2
        dark:border-gray-600
        dark:bg-gray-800
        dark:hover:border-blue-800
        dark:focus-visible:ring-offset-gray-900
      "
    >
      {/* SLIDING CIRCLE */}
      <span
        className={`
          absolute
          top-1
          flex
          h-7
          w-7
          items-center
          justify-center
          rounded-full
          shadow-sm
          transition-transform
          duration-200
          ease-in-out
          ${
            isDark
              ? "translate-x-7 bg-[#0F2F8F] text-white"
              : "translate-x-0 bg-[#DCE9FA] text-[#1E4FD8]"
          }
        `}
      >
        {isDark ? (
          <Moon size={16} strokeWidth={2} />
        ) : (
          <Sun size={16} strokeWidth={2} />
        )}
      </span>
    </button>
  );
}
