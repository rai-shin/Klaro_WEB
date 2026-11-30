
"use client";

import { ReactNode, useState } from "react";
import { Menu } from "lucide-react";
import Sidebar from "@/components/Sidebar";

type AppLayoutProps = {
  children: ReactNode;
};

export default function AppLayout({ children }: AppLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F9FC] dark:bg-gray-950">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="min-h-screen min-w-0 transition-[margin] duration-300 lg:ml-[76px]">
        {/* Mobile menu button */}
        <div className="sticky top-0 z-30 flex items-center border-b border-[#E3EBF5] bg-white px-4 py-3 shadow-[0_1px_3px_rgba(15,47,143,0.04)] dark:border-gray-800 dark:bg-gray-900 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-[#475569] transition-colors hover:bg-[#DCE9FA] hover:text-[#1E4FD8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] focus-visible:ring-offset-2 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-blue-400 dark:focus-visible:ring-offset-gray-900"
            aria-label="Open navigation menu"
          >
            <Menu size={22} />
          </button>
        </div>

        {children}
      </main>
    </div>
  );
}
