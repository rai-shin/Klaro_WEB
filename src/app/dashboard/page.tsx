
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";

import AppLayout from "@/components/AppLayout";
import LoadingScreen from "@/components/LoadingScreen";

type DashboardData = {
  summary: {
    totalPatients: number;
    visitsToday: number;
    medicineAlerts: number;
    processedDocuments: number;
  };
  clinicVisits: {
    days: { date: string; day: string; visits: number }[];
    total: number;
  };
  topComplaints: { complaint: string; count: number }[];
  ocrReview: {
    accepted: number;
    ignored: number;
    pending: number;
    suggested: number;
    flagged: number;
    totalWords: number;
    highConfidence: number;
    moderateConfidence: number;
    lowConfidence: number;
  };
  medicineAlerts: {
    id: number;
    medicine: string;
    type: "expiry" | "expired" | "out-of-stock" | "low-stock";
    badge: string;
    description: string;
  }[];
  recentActivity: {
    id: number;
    description: string;
    time: string;
    type: string;
  }[];
  recentVisits: {
    id: number;
    time: string;
    patient: string;
    program: string;
    complaint: string;
    medicine: string;
    source: string;
  }[];
};

type SearchPatient = {
  id: number;
  studentId: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
};

type SearchFolder = {
  id: number;
  name: string;
  _count?: {
    documents: number;
  };
};

type SearchMedicine = {
  id: number;
  name: string;
  availableStock: number;
};

const quickActions = [
  {
    title: "Add Patient",
    description: "Register manually or import",
    href: "/patients",
    style: "primary",
  },
  {
    title: "Scan ID",
    description: "Log a visit in seconds",
    href: "/visitation-log",
    style: "secondary",
  },
  {
    title: "Scan Logbook",
    description: "Camera + OCR for pages",
    href: "/visitation-log",
    style: "secondary",
  },
  {
    title: "Upload Health Record",
    description: "Run OCR and auto-fill",
    href: "/patients",
    style: "secondary",
  },
  {
    title: "Add Medicine Stock",
    description: "Record items received",
    href: "/medicine-log",
    style: "accent",
  },
];

function getGreeting() {
  const hour = new Date().getHours();

  if (hour < 12) return "Good Morning";
  if (hour < 18) return "Good Afternoon";
  return "Good Evening";
}

export default function DashboardPage() {
  const [currentDate, setCurrentDate] = useState("");
  const [greeting, setGreeting] = useState("Good Morning");
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  // Logged-in staff profile
const { data: session } = authClient.useSession();

const staffName = session?.user?.name || "Staff";

const staffRole = session?.user?.role
  ? session.user.role.charAt(0).toUpperCase() +
    session.user.role.slice(1).toLowerCase()
  : "Staff";

// Notification panel
const [isNotificationOpen, setIsNotificationOpen] = useState(false);

// Global search
const [searchQuery, setSearchQuery] = useState("");
const [searchPatients, setSearchPatients] = useState<SearchPatient[]>([]);
const [searchFolders, setSearchFolders] = useState<SearchFolder[]>([]);
const [searchMedicines, setSearchMedicines] = useState<SearchMedicine[]>([]);
const [isSearching, setIsSearching] = useState(false);
const [isSearchOpen, setIsSearchOpen] = useState(false);

const searchContainerRef = useRef<HTMLDivElement>(null);
const notificationContainerRef = useRef<HTMLDivElement>(null);

// Close search and notification panels when clicking outside
useEffect(() => {
  function handleClickOutside(event: MouseEvent) {
    const target = event.target as Node;

    if (!searchContainerRef.current?.contains(target)) {
      setIsSearchOpen(false);
    }

    if (!notificationContainerRef.current?.contains(target)) {
      setIsNotificationOpen(false);
    }
  }

  document.addEventListener("mousedown", handleClickOutside);

  return () => {
    document.removeEventListener("mousedown", handleClickOutside);
  };
}, []);

  useEffect(() => {
    const now = new Date();

    setGreeting(getGreeting());
    setCurrentDate(
      now.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    );

    let isMounted = true;

    async function loadDashboard() {
      try {
        setIsLoading(true);
        setError("");

        const response = await fetch("/api/dashboard", {
          method: "GET",
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Failed to load dashboard data.");
        }

        if (isMounted) {
          setDashboardData(result as DashboardData);
        }
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong while loading the dashboard."
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      isMounted = false;
    };
  }, []);


  // Global search: patients, clinic folders, and medicines
  useEffect(() => {
    const query = searchQuery.trim();

    if (query.length < 2) {
      setSearchPatients([]);
      setSearchFolders([]);
      setSearchMedicines([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();

    const timeoutId = setTimeout(async () => {
      try {
        setIsSearching(true);

        const [patientsResponse, foldersResponse, medicinesResponse] =
          await Promise.all([
            fetch(
              `/api/patients?search=${encodeURIComponent(query)}`,
              { signal: controller.signal }
            ),
            fetch(
              `/api/clinic-folders?search=${encodeURIComponent(query)}`,
              { signal: controller.signal }
            ),
            fetch(
              `/api/medicines?search=${encodeURIComponent(query)}`,
              { signal: controller.signal }
            ),
          ]);

        if (
          !patientsResponse.ok ||
          !foldersResponse.ok ||
          !medicinesResponse.ok
        ) {
          throw new Error("Search request failed.");
        }

        const [patients, foldersResult, medicines] = await Promise.all([
          patientsResponse.json(),
          foldersResponse.json(),
          medicinesResponse.json(),
        ]);

        setSearchPatients(patients);
        setSearchFolders(foldersResult.folders ?? []);
        setSearchMedicines(medicines);
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError") {
          console.error("Dashboard search failed:", err);
          setSearchPatients([]);
          setSearchFolders([]);
          setSearchMedicines([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [searchQuery]);

  if (isLoading) {
    return <LoadingScreen />;
  }

  const summaryCards = dashboardData
    ? [
        {
          title: "TOTAL PATIENTS",
          value: dashboardData.summary.totalPatients.toLocaleString(),
          description: "Active registered patients",
          valueColor: "text-[#0F2F8F]",
        },
        {
          title: "VISITS TODAY",
          value: dashboardData.summary.visitsToday.toLocaleString(),
          description: "Recorded clinic visits today",
          valueColor: "text-[#1E4FD8]",
        },
        {
          title: "MEDICINE ALERTS",
          value: dashboardData.summary.medicineAlerts.toLocaleString(),
          description: "Medicines requiring attention",
          valueColor: "text-[#A1271B]",
        },
        {
          title: "RECORDS SCANNED",
          value: dashboardData.summary.processedDocuments.toLocaleString(),
          description: "Active documents with OCR results",
          valueColor: "text-[#0F2F8F]",
        },
      ]
    : [];

  const ocrAccuracy = dashboardData
    ? [
        {
          label: "Green",
          description: "High confidence (90% and above)",
          count: dashboardData.ocrReview.highConfidence,
          color: "#1F7A44",
        },
        {
          label: "Yellow",
          description: "Moderate confidence (70–89%)",
          count: dashboardData.ocrReview.moderateConfidence,
          color: "#F5B301",
        },
        {
          label: "Red",
          description: "Low confidence (below 70%)",
          count: dashboardData.ocrReview.lowConfidence,
          color: "#B42318",
        },
      ].map((item) => ({
        ...item,
        percentage:
          dashboardData.ocrReview.totalWords > 0
            ? (item.count / dashboardData.ocrReview.totalWords) * 100
            : 0,
      }))
    : [];

  const maxVisits = Math.max(
    1,
    ...(dashboardData?.clinicVisits.days.map((item) => item.visits) ?? [0])
  );

  const maxComplaintCount = Math.max(
    1,
    ...(dashboardData?.topComplaints.map((item) => item.count) ?? [0])
  );

  return (
    <AppLayout>
      <div className="min-h-screen bg-[#F7F9FC] dark:bg-gray-950">
        <div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6 lg:p-8">

          {/* Dashboard Header */}
          <header className="flex flex-wrap items-center justify-end gap-3">
            <div
              ref={searchContainerRef}
              className="relative w-full min-w-0 sm:w-[240px] sm:flex-none"
            >
              <svg
                className="pointer-events-none absolute left-3 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#64748B]"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="m16 16 4 4" />
              </svg>

              <input
                type="search"
                placeholder="Search patients, folders, medicine..."
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setIsSearchOpen(true);
                }}
                onFocus={() => setIsSearchOpen(true)}
                className="h-10 w-full rounded-lg border border-[#D3DBE6] bg-white pl-9 pr-3 text-sm text-[#0F172A] outline-none placeholder:text-[#64748B] focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              />
              {isSearchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute left-0 top-full z-50 mt-2 max-h-[420px] w-full min-w-[300px] overflow-y-auto rounded-xl border border-[#D3DBE6] bg-white py-2 shadow-lg dark:border-gray-700 dark:bg-gray-800 sm:w-[360px]">
                  {isSearching ? (
                    <p className="px-4 py-5 text-center text-sm text-[#64748B] dark:text-gray-400">
                      Searching...
                    </p>
                  ) : (
                    <>
                      {/* Patients */}
                      {searchPatients.length > 0 && (
                        <div className="py-1">
                          <p className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#64748B] dark:text-gray-400">
                            Patients
                          </p>

                          {searchPatients.map((patient) => {
                            const fullName = [
                              patient.firstName,
                              patient.middleName,
                              patient.lastName,
                            ]
                              .filter(Boolean)
                              .join(" ");

                            return (
                              <Link
                                key={patient.id}
                                href={`/patients/${patient.id}`}
                                onClick={() => setIsSearchOpen(false)}
                                className="block px-4 py-2.5 transition hover:bg-[#F1F5F9] dark:hover:bg-gray-700"
                              >
                                <p className="text-sm font-semibold text-[#0F172A] dark:text-gray-100">
                                  {fullName}
                                </p>
                                <p className="mt-0.5 text-xs text-[#64748B] dark:text-gray-400">
                                  Student ID: {patient.studentId}
                                </p>
                              </Link>
                            );
                          })}
                        </div>
                      )}

                      {/* Clinic Folders */}
                      {searchFolders.length > 0 && (
                        <div className="border-t border-[#EDF1F6] py-1 dark:border-gray-700">
                          <p className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#64748B] dark:text-gray-400">
                            Clinic Folders
                          </p>

                          {searchFolders.map((folder) => (
                            <Link
                              key={folder.id}
                              href="/clinic-folder"
                              onClick={() => setIsSearchOpen(false)}
                              className="block px-4 py-2.5 transition hover:bg-[#F1F5F9] dark:hover:bg-gray-700"
                            >
                              <p className="text-sm font-semibold text-[#0F172A] dark:text-gray-100">
                                {folder.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[#64748B] dark:text-gray-400">
                                {folder._count?.documents ?? 0} documents
                              </p>
                            </Link>
                          ))}
                        </div>
                      )}

                      {/* Medicines */}
                      {searchMedicines.length > 0 && (
                        <div className="border-t border-[#EDF1F6] py-1 dark:border-gray-700">
                          <p className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#64748B] dark:text-gray-400">
                            Medicines
                          </p>

                          {searchMedicines.map((medicine) => (
                            <Link
                              key={medicine.id}
                              href="/medicine-log"
                              onClick={() => setIsSearchOpen(false)}
                              className="block px-4 py-2.5 transition hover:bg-[#F1F5F9] dark:hover:bg-gray-700"
                            >
                              <p className="text-sm font-semibold text-[#0F172A] dark:text-gray-100">
                                {medicine.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[#64748B] dark:text-gray-400">
                                Available stock: {medicine.availableStock}
                              </p>
                            </Link>
                          ))}
                        </div>
                      )}

                      {/* No Results */}
                      {!searchPatients.length &&
                        !searchFolders.length &&
                        !searchMedicines.length && (
                          <p className="px-4 py-5 text-center text-sm text-[#64748B] dark:text-gray-400">
                            No results found for "{searchQuery.trim()}".
                          </p>
                        )}
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {/* Notification Bell */}
              <div
                ref={notificationContainerRef}
                className="relative"
              >
                <button
                  type="button"
                  aria-label="Notifications"
                  aria-expanded={isNotificationOpen}
                  onClick={() => setIsNotificationOpen((previous) => !previous)}
                  className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-[#D3DBE6] bg-white text-[#334155] transition hover:bg-[#F7F9FC] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M10 21h4"
                    />
                  </svg>

                  {(dashboardData?.medicineAlerts.length ?? 0) > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B42318] px-1 text-[10px] font-bold text-white">
                      {dashboardData!.medicineAlerts.length > 99
                        ? "99+"
                        : dashboardData!.medicineAlerts.length}
                    </span>
                  )}
                </button>

                {/* Notification Panel */}
                {isNotificationOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[#D3DBE6] bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex items-center justify-between border-b border-[#EDF1F6] px-4 py-3 dark:border-gray-700">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A] dark:text-gray-100">
                          Notifications
                        </h3>
                        <p className="mt-0.5 text-xs text-[#64748B] dark:text-gray-400">
                          Medicine alerts
                        </p>
                      </div>

                      <span className="rounded-full bg-[#FEF2F2] px-2.5 py-1 text-xs font-bold text-[#B42318] dark:bg-red-950 dark:text-red-300">
                        {(dashboardData?.medicineAlerts.length ?? 0)} alerts
                      </span>
                    </div>

                    <div className="max-h-[320px] overflow-y-auto">
                      {(dashboardData?.medicineAlerts ?? []).length > 0 ? (
                        (dashboardData?.medicineAlerts ?? []).map((alert, index) => (
                          <Link
                            key={`${alert.medicine}-${index}`}
                            href="/medicine-log"
                            onClick={() => setIsNotificationOpen(false)}
                            className="block border-b border-[#EDF1F6] px-4 py-3 transition hover:bg-[#F7F9FC] dark:border-gray-700 dark:hover:bg-gray-700"
                          >
                            <p className="text-sm font-semibold text-[#0F172A] dark:text-gray-100">
                              {alert.medicine}
                            </p>
                            <p className="mt-1 text-xs text-[#64748B] dark:text-gray-400">
                              {alert.description}
                            </p>
                            <span className="mt-2 inline-block rounded-full bg-[#FEF2F2] px-2 py-1 text-[10px] font-bold text-[#B42318] dark:bg-red-950 dark:text-red-300">
                              {alert.type}
                            </span>
                          </Link>
                        ))
                      ) : (
                        <p className="px-4 py-8 text-center text-sm text-[#64748B] dark:text-gray-400">
                          No medicine alerts at the moment.
                        </p>
                      )}
                    </div>

                    <Link
                      href="/medicine-log"
                      onClick={() => setIsNotificationOpen(false)}
                      className="block border-t border-[#EDF1F6] px-4 py-3 text-center text-sm font-semibold text-[#1E4FD8] transition hover:bg-[#F7F9FC] dark:border-gray-700 dark:hover:bg-gray-700"
                    >
                      View medicine log
                    </Link>
                  </div>
                )}
              </div>

              {/* Staff Profile */}
              <Link
                href="/settings"
                aria-label="Open settings"
                className="flex items-center gap-2.5 rounded-lg p-1 transition hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] dark:hover:bg-gray-700"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DCE8F5] text-sm font-extrabold text-[#0F2F8F]">
                  {staffName.charAt(0).toUpperCase()}
                </div>

                <div className="hidden sm:block">
                  <p className="text-sm font-bold text-[#0F172A] dark:text-gray-100">
                    {staffName}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-gray-400">
                    {staffRole}
                  </p>
                </div>
              </Link>
            </div>
          </header>

          {/* Welcome Section */}
          <section className="relative overflow-hidden rounded-xl border border-[#D5E3F4] bg-gradient-to-r from-[#DCE9FA] via-[#E6EFFB] to-[#EEF4FD] px-5 py-6 sm:px-7">
            <div
              className="pointer-events-none absolute -right-10 -top-24 h-64 w-64 rounded-full"
              style={{
                background:
                  "radial-gradient(circle, rgba(205,238,230,0.95), transparent 70%)",
              }}
            />

            <div className="relative flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#0F2F8F] sm:text-[28px]">
                  {greeting}, {staffName}!
                </h1>

                <p className="mt-1 text-sm text-[#4A607D] sm:text-[15px]">
                  Here is the clinic at a glance.
                </p>
              </div>

              <p className="text-sm font-medium text-[#4A607D] sm:text-[15px]">
                {currentDate}
              </p>
            </div>
          </section>

          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error} Please refresh the page to try again.
            </div>
          )}

          {/* Summary Cards */}
          <section
            aria-label="Key numbers"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {isLoading
              ? Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="h-[118px] animate-pulse rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800" />
                ))
              : summaryCards.map((card) => (
              <div
                key={card.title}
                className="flex flex-col gap-1.5 rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"
              >
                <p className="text-[13px] font-semibold text-[#475569] dark:text-gray-400">
                  {card.title}
                </p>

                <p
                  className={`text-[30px] font-extrabold tracking-tight sm:text-[34px] ${card.valueColor}`}
                >
                  {card.value}
                </p>

                <p className="text-[13px] text-[#64748B] dark:text-gray-400">
                  {card.description}
                </p>
              </div>
            ))}
          </section>

          {/* Quick Actions */}
          <section>
            <h2 className="mb-3 text-lg font-bold tracking-tight text-[#0F172A] dark:text-gray-100">
              Quick Actions
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {quickActions.map((action) => {
                const style =
                  action.style === "primary"
                    ? "border-[#1E4FD8] bg-[#1E4FD8] text-white hover:bg-[#1742B5]"
                    : action.style === "accent"
                      ? "border-[#9FD9CC] bg-[#CDEEE6] text-[#0B4F4A] hover:bg-[#BDE6DC]"
                      : "border-[#C5D5E8] bg-white text-[#0F2F8F] hover:border-[#1E4FD8] hover:bg-[#F7F9FC] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100";

                const descriptionStyle =
                  action.style === "primary"
                    ? "text-blue-100"
                    : action.style === "accent"
                      ? "text-[#0B4F4A]"
                      : "text-[#64748B] dark:text-gray-400";

                return (
                  <Link
                    key={action.title}
                    href={action.href}
                    className={`group flex min-h-[104px] flex-col justify-between gap-3 rounded-xl border p-[18px] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] focus-visible:ring-offset-2 active:translate-y-0 active:shadow-sm ${style}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-[15px] font-bold">
                        {action.title}
                      </span>

                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/5 transition-all duration-200 group-hover:translate-x-0.5 group-hover:bg-black/10 group-hover:dark:bg-white/15 dark:bg-white/10"
                      >
                        <svg
                          viewBox="0 0 20 20"
                          fill="none"
                          className="h-4 w-4"
                        >
                          <path
                            d="M5.5 14.5L14.5 5.5M6.5 5.5H14.5V13.5"
                            stroke="currentColor"
                            strokeWidth="1.7"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    </div>

                    <span className={`text-[13px] leading-relaxed ${descriptionStyle}`}>
                      {action.description}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Dashboard Graphs */}
          <section className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.15fr_0.85fr]">

            {/* Clinic Visits */}
            <div className="h-full rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-[22px]">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-bold text-[#0F172A] dark:text-gray-100">
                  Clinic Visits · Last 7 days
                </h2>

                <p className="shrink-0 text-[13px] text-[#64748B] dark:text-gray-400">
                  {dashboardData ? `${dashboardData.clinicVisits.total} visits` : "Loading..."}
                </p>
              </div>

              <div className="mt-15 flex h-[165px] items-end justify-between gap-2 border-b border-[#E1E7EF] pb-0">
                {(dashboardData?.clinicVisits.days ?? []).map((item) => (
                  <div
                    key={item.date}
                    className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                  >
                    <span className="text-xs font-semibold tabular-nums text-[#334155] dark:text-gray-300">
                      {item.visits}
                    </span>

                    <div
                      className="w-full max-w-11 rounded-t-lg bg-[#1E4FD8]"
                      style={{
                        height: `${(item.visits / maxVisits) * 105}px`,
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="mt-2 flex justify-between gap-2">
                {(dashboardData?.clinicVisits.days ?? []).map((item) => (
                  <span
                    key={item.date}
                    className="min-w-0 flex-1 text-center text-xs text-[#64748B] dark:text-gray-400"
                  >
                    {item.day}
                  </span>
                ))}
              </div>
            </div>

            {/* Top Complaints */}
            <div className="h-full rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-[22px]">
              <h2 className="text-[17px] font-bold text-[#0F172A] dark:text-gray-100">
                Top Complaints This Month
              </h2>

              <div className="mt-5 space-y-4">
                {dashboardData?.topComplaints.length ? dashboardData.topComplaints.map((item) => (
                  <div key={item.complaint}>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="text-sm text-[#0F172A] dark:text-gray-200">
                        {item.complaint}
                      </span>

                      <span className="text-sm font-semibold tabular-nums text-[#334155] dark:text-gray-200">
                        {item.count}
                      </span>
                    </div>

                    <div className="h-2 overflow-hidden rounded-full bg-[#E8F0F9]">
                      <div
                        className="h-full rounded-full bg-[#1E4FD8]"
                        style={{
                          width: `${(item.count / maxComplaintCount) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                )) : (
                  <p className="py-6 text-sm text-[#64748B] dark:text-gray-400">
                    No complaint records have been recorded this month.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* OCR Accuracy and Medicine Alerts */}
          <section className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">

            {/* OCR Accuracy */}
            <div className="flex h-full flex-col rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-[22px]">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-bold text-[#0F172A] dark:text-gray-100">
                  OCR Confidence Distribution
                </h2>

                <p className="shrink-0 text-[13px] text-[#64748B] dark:text-gray-400">
                  {dashboardData ? `${dashboardData.ocrReview.totalWords.toLocaleString()} words · All time` : "Loading..."}
                </p>
              </div>

              {/* Accuracy Bar */}
              <div className="mt-5 flex h-4 w-full overflow-hidden rounded-full">
                {ocrAccuracy.map((item) => (
                  <div
                    key={item.label}
                    style={{
                      width: `${item.percentage.toFixed(1)}%`,
                      backgroundColor:
                        item.color,
                    }}
                  />
                ))}
              </div>

              {/* Accuracy Breakdown */}
              <div className="mt-5 flex flex-col gap-2">
                {ocrAccuracy.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3"
                  >
                    <p className="min-w-0 text-sm text-[#0F172A] dark:text-gray-200">
                      <span
                        className="font-bold"
                        style={{ color: item.color }}
                      >
                        {item.label}
                      </span>
                      <span className="mx-1.5 text-[#64748B]">·</span>
                      <span>{item.description}</span>
                    </p>

                    <span className="shrink-0 text-sm font-bold tabular-nums text-[#0F172A] dark:text-gray-100">
                      {item.percentage.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>

              {/* Review Button */}
              <div className="mt-auto flex justify-center pt-5">
                <Link
                  href="/ocr"
                  className="flex min-h-11 w-full items-center justify-center rounded-lg border border-[#BDE6DC] bg-[#E4F5F1] px-4 py-3 text-center text-sm font-bold text-[#0B4F4A] transition hover:bg-[#CDEEE6]"
                >
                  Review {dashboardData?.ocrReview.flagged ?? 0} flagged words
                </Link>
              </div>
            </div>

            {/* Medicine Alerts */}
            <div className="flex h-full flex-col rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-[22px]">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-bold text-[#0F172A] dark:text-gray-100">
                  Medicine Alerts
                </h2>

                <Link
                  href="/medicine-log"
                  className="shrink-0 text-[13px] font-semibold text-[#1E4FD8] transition hover:underline"
                >
                  View all
                </Link>
              </div>

              <div className="mt-3">
                {dashboardData?.medicineAlerts.length ? dashboardData.medicineAlerts.map((item, index) => (
                  <div key={item.id}>
                    {index > 0 && (
                      <div className="border-t border-[#EDF1F6] dark:border-gray-700" />
                    )}

                    <div className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#0F172A] dark:text-gray-100">
                          {item.medicine}
                        </h3>

                        <p className="mt-1 text-xs text-[#64748B] dark:text-gray-400">
                          {item.description}
                        </p>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                          item.type === "expired" || item.type === "out-of-stock"
                            ? "bg-[#FDE1DE] text-[#A1271B]"
                            : item.type === "low-stock"
                              ? "bg-[#FFF0B3] text-[#805B00]"
                              : "bg-[#FEF3C7] text-[#7A5200]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    </div>
                  </div>
                )) : (
                  <p className="py-6 text-sm text-[#64748B] dark:text-gray-400">
                    No medicine alerts at this time.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Recent Activity and Recent Visits */}
          <section className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-2">

            {/* Recent Activity */}
            <div className="flex h-full flex-col rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-[22px]">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-bold text-[#0F172A] dark:text-gray-100">
                  Recent Activity
                </h2>

                <Link
                  href="/settings"
                  className="shrink-0 text-[13px] font-semibold text-[#1E4FD8] transition hover:underline"
                >
                  History
                </Link>
              </div>

              <div>
                {dashboardData?.recentActivity.length ? dashboardData.recentActivity.map((item) => (
                  <div
                    key={item.id}
                    className="flex gap-3 border-t border-[#EDF1F6] py-3 dark:border-gray-700"
                  >
                    <span className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-[#1F7A72]" />

                    <div className="min-w-0">
                      <p className="text-sm text-[#0F172A] dark:text-gray-200">
                        {item.description}
                      </p>

                      <p className="mt-1 text-xs text-[#64748B] dark:text-gray-400">
                        {item.time}
                      </p>
                    </div>
                  </div>
                )) : (
                  <p className="border-t border-[#EDF1F6] py-6 text-sm text-[#64748B] dark:border-gray-700 dark:text-gray-400">
                    No recent activity found.
                  </p>
                )}
              </div>
            </div>

            {/* Recent Visits */}
            <div className="flex h-full flex-col rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-[22px]">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-bold text-[#0F172A] dark:text-gray-100">
                  Recent Visits
                </h2>

                <Link
                  href="/visitation-log"
                  className="shrink-0 text-[13px] font-semibold text-[#1E4FD8] transition hover:underline"
                >
                  Open visitation log
                </Link>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="text-xs tracking-wide text-[#475569] dark:text-gray-400">
                      <th className="px-2 py-3 font-semibold">TIME</th>
                      <th className="px-2 py-3 font-semibold">PATIENT</th>
                      <th className="px-2 py-3 font-semibold">PROGRAM</th>
                      <th className="px-2 py-3 font-semibold">COMPLAINT</th>
                      <th className="px-2 py-3 font-semibold">MEDICINE</th>
                      <th className="px-2 py-3 font-semibold">SOURCE</th>
                    </tr>
                  </thead>

                  <tbody>
                    {dashboardData?.recentVisits.length ? dashboardData.recentVisits.map((visit) => (
                      <tr
                        key={visit.id}
                        className="border-t border-[#EDF1F6] dark:border-gray-700"
                      >
                        <td className="whitespace-nowrap px-2 py-3 text-[#334155] dark:text-gray-300">
                          {visit.time}
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 font-semibold text-[#0F172A] dark:text-gray-100">
                          {visit.patient}
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-[#334155] dark:text-gray-300">
                          {visit.program}
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-[#334155] dark:text-gray-300">
                          {visit.complaint}
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-[#334155] dark:text-gray-300">
                          {visit.medicine}
                        </td>

                        <td className="whitespace-nowrap px-2 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
                              visit.source === "Registered Patient"
                                ? "bg-[#E8F0F9] text-[#0F2F8F]"
                                : "bg-[#F1F5F9] text-[#334155] dark:bg-gray-700 dark:text-gray-200"
                            }`}
                          >
                            {visit.source}
                          </span>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={6} className="border-t border-[#EDF1F6] px-2 py-8 text-center text-sm text-[#64748B] dark:border-gray-700 dark:text-gray-400">
                          No recent visits found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

        </div>
      </div>
    </AppLayout>
  );
}
