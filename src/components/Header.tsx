
"use client";

import { Menu } from "lucide-react";

type HeaderProps = {
  onMenuClick?: () => void;
};

export default function Header({
  onMenuClick,
}: HeaderProps) {
  return (
    <header className="flex h-20 items-center justify-between border-b border-[#E3EBF5] bg-white px-4 shadow-[0_1px_3px_rgba(15,47,143,0.04)] sm:px-6 lg:px-8 dark:border-gray-700 dark:bg-gray-900">

      {/* LEFT SIDE */}
      <div className="flex min-w-0 items-center gap-3">

        {/* MOBILE MENU BUTTON */}
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#DCE9FA] hover:text-[#1E4FD8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-blue-400 lg:hidden"
        >
          <Menu size={22} />
        </button>

        {/* PAGE TITLE */}
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold tracking-tight text-[#0F2F8F] dark:text-gray-100 sm:text-xl">
            School Clinic Document Management System
          </h2>
        </div>
      </div>

      {/* RIGHT SIDE */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">

        {/* USER INFORMATION */}
        <div className="hidden text-right sm:block">
          <p className="text-sm font-semibold text-[#0F172A] dark:text-gray-100">
            Clinic Staff
          </p>

          <p className="text-xs text-[#64748B] dark:text-gray-400">
            Prototype Account
          </p>
        </div>

        {/* USER AVATAR */}
        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#C5D8F5] bg-[#DCE9FA] text-sm font-semibold text-[#1E4FD8] sm:h-10 sm:w-10 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300">
          CS
        </div>

      </div>
    </header>
  );
}
