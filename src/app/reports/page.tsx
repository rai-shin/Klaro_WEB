
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AppLayout from "@/components/AppLayout";
import LoadingScreen from "@/components/LoadingScreen";
import {
  Users,
  UserMinus,
  FileCheck,
  Activity,
  Stethoscope,
  TrendingUp,
  Pill,
  Package,
  AlertTriangle,
  Clock,
  ScanText,
  CheckCircle2,
  FileSpreadsheet,
  FileDown,
  Loader2,
  ChevronDown,
} from "lucide-react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type Period = "today" | "week" | "month";
type Tab = "patients" | "visits" | "medicine" | "ocr";

type ReportData = {
  period: Period;
  dateRange: {
    start: string;
    end: string;
  };
  patients: {
    total: number;
    others: number;
    archived: number;
    newlyRegistered: number;
    withDocuments: number;
    withoutDocuments: number;
    byProgram: {
      program: string;
      count: number;
    }[];
    byYearLevel: {
      yearLevel: string;
      count: number;
    }[];
    byGender: {
      gender: string;
      count: number;
    }[];
    byType: {
      patientType: string;
      count: number;
    }[];
  };
  visits: {
    total: number;
    dailyAverage: number;
    byComplaint: {
      complaint: string;
      count: number;
    }[];
    byDate: {
      date: string;
      count: number;
    }[];
    medicinesGiven: {
      medicine: string;
      quantity: number;
      visits: number;
    }[];
    informed: {
      adviser: {
        count: number;
        percentage: number;
      };
      guardian: {
        count: number;
        percentage: number;
      };
    };
    byPatientType: {
      student: number;
      others: {
        total: number;
        breakdown: {
          patientType: string;
          count: number;
        }[];
      };
    };
  };
  medicine: {
    totalMedicines: number;
    medicinesWithStock: number;
    medicinesWithoutStock: number;
    totalRemainingStock: number;
    totalDispensed: number;
    lowStockBatches: number;
    expiringBatches: number;
    usage: {
      medicine: string;
      quantity: number;
    }[];
  };
  ocr: {
    totalProcessed: number;
    averageConfidence: number;
    changedDocuments: number;
    unchangedDocuments: number;
    statusBreakdown: {
      status: string;
      count: number;
    }[];
    processingMethods: {
      method: string;
      count: number;
    }[];
  };
};

const tabs: {
  id: Tab;
  label: string;
}[] = [
  { id: "patients", label: "Patients" },
  { id: "visits", label: "Visits" },
  { id: "medicine", label: "Medicine" },
  { id: "ocr", label: "OCR" },
];

const formatNumber = (value: number) =>
  new Intl.NumberFormat("en-PH").format(value || 0);

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const formatMonth = (value: string) =>
  new Date(value).toLocaleDateString("en-PH", {
    month: "short",
    year: "numeric",
  });

const periodLabel = (period: Period) => {
  switch (period) {
    case "today":
      return "Today";
    case "week":
      return "This week";
    case "month":
      return "This month";
  }
};

function SummaryCard({
  title,
  value,
  subtitle,
  icon: Icon,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: typeof Users;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-[#E3EBF5] bg-white p-[18px] shadow-[0_2px_8px_rgba(15,47,143,0.04)]">
      <p className="truncate text-[13px] font-semibold text-[#475569]">
        {title}
      </p>

      <p className="mt-1 truncate text-[30px] font-extrabold leading-9 tracking-tight text-[#0F2F8F]">
        {value}
      </p>

      <p className="truncate text-[13px] text-[#64748B]">
        {subtitle}
      </p>
    </div>
  );
}

function ReportPanel({
  title,
  subtitle,
  children,
  compact = false,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-[#E3EBF5] bg-white shadow-[0_2px_8px_rgba(15,47,143,0.04)] ${
        compact ? "p-4" : "p-5 sm:p-[22px]"
      }`}
    >
      <div className={compact ? "mb-3" : "mb-5"}>
        <h2
          className={`font-bold text-[#0F172A] ${
            compact ? "text-[15px]" : "text-[17px]"
          }`}
        >
          {title}
        </h2>

        {subtitle && (
          <p
            className={`mt-1 text-[#64748B] ${
              compact ? "text-[12px]" : "text-[13px]"
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>

      {children}
    </section>
  );
}

function HorizontalBars({
  items,
  labelKey,
  valueKey,
  color = "bg-[#1E4FD8]",
}: {
  items: Record<string, string | number>[];
  labelKey: string;
  valueKey: string;
  color?: string;
}) {
  const maximum = Math.max(
    1,
    ...items.map((item) => Number(item[valueKey]) || 0)
  );

  if (!items.length) {
    return (
      <div className="flex min-h-40 items-center justify-center text-sm text-[#64748B]">
        No data available for this period.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => {
        const value = Number(item[valueKey]) || 0;
        const percentage = (value / maximum) * 100;

        return (
          <div key={`${String(item[labelKey])}-${index}`}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-[#0F172A]">
                {String(item[labelKey])}
              </span>

              <span className="shrink-0 font-bold text-[#0F172A]">
                {formatNumber(value)}
              </span>
            </div>

            <div className="h-[10px] overflow-hidden rounded-full bg-[#E8F0F9]">
              <div
                className={`h-full rounded-full ${color} transition-all duration-500`}
                style={{ width: `${percentage}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatusBadge({
  label,
  type = "blue",
}: {
  label: string;
  type?: "green" | "yellow" | "red" | "blue";
}) {
  const styles = {
    green: "bg-[#DDF3E6] text-[#1B6B3D]",
    yellow: "bg-[#FEF3C7] text-[#7A5200]",
    red: "bg-[#FDE1DE] text-[#A1271B]",
    blue: "bg-[#DCE9FA] text-[#0F2F8F]",
  };

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${styles[type]}`}
    >
      {label}
    </span>
  );
}

function DataTable({
  headers,
  rows,
  emptyMessage = "No records found for this period.",
}: {
  headers: string[];
  rows: React.ReactNode[][];
  emptyMessage?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[430px] border-collapse text-left text-sm">
        <thead>
          <tr className="text-[12px] tracking-wide text-[#475569]">
            {headers.map((header) => (
              <th
                key={header}
                className="px-2 py-3 font-semibold sm:px-3"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.length > 0 ? (
            rows.map((row, index) => (
              <tr
                key={index}
                className="border-t border-[#EDF1F6]"
              >
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className="px-2 py-3 text-[#0F172A] sm:px-3"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={headers.length}
                className="px-3 py-12 text-center text-sm text-[#64748B]"
              >
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState<Tab>("patients");
  const [period, setPeriod] = useState<Period>("month");
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/reports?period=${period}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);

        throw new Error(
          result?.message || `Unable to load reports (${response.status}).`
        );
      }

      const result: ReportData = await response.json();
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading reports."
      );
    } finally {
      setLoading(false);
      setIsInitialLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const reportTitle =
    tabs.find((tab) => tab.id === activeTab)?.label || "Reports";

  const exportRows = useMemo(() => {
    if (!data) return [];

    if (activeTab === "patients") {
      return [
        ["Metric", "Value"],
        ["Total Registered Patients", data.patients.total],
        ["Other Patients", data.patients.others],
        ["Archived patients", data.patients.archived],
        ["Newly registered", data.patients.newlyRegistered],
        ["With active documents", data.patients.withDocuments],
        ["Without active documents", data.patients.withoutDocuments],
        [],
        ["Program", "Patients"],
        ...data.patients.byProgram.map((item) => [
          item.program,
          item.count,
        ]),
        [],
        ["Year Level", "Patients"],
        ...data.patients.byYearLevel.map((item) => [
          item.yearLevel,
          item.count,
        ]),
        [],
        ["Gender", "Patients"],
        ...data.patients.byGender.map((item) => [
          item.gender,
          item.count,
        ]),
        [],
        ["Other Patient Type", "Patients"],
        ...data.patients.byType.map((item) => [
          item.patientType,
          item.count,
        ]),
      ];
    }

    if (activeTab === "visits") {
      return [
        ["VISITS SUMMARY", ""],
        ["Total visits", data.visits.total],
        ["Daily average", data.visits.dailyAverage],
        [],
        ["VISITS BY COMPLAINT", ""],
        ["Complaint", "Visits"],
        ...data.visits.byComplaint.map((item) => [
          item.complaint,
          item.count,
        ]),
        [],
        ["MEDICINE GIVEN", ""],
        ["Medicine", "Total quantity", "Number of visits"],
        ...data.visits.medicinesGiven.map((item) => [
          item.medicine,
          item.quantity,
          item.visits,
        ]),
        [],
        ["INFORMED TEACHERS / ADVISERS AND GUARDIANS", ""],
        [
          "Adviser informed",
          `${data.visits.informed.adviser.count} visits`,
          `${data.visits.informed.adviser.percentage}%`,
        ],
        [
          "Guardian informed",
          `${data.visits.informed.guardian.count} visits`,
          `${data.visits.informed.guardian.percentage}%`,
        ],
        [],
        ["VISITS BY PATIENT TYPE", ""],
        ["Patient Type", "Visits"],
        ["Student", data.visits.byPatientType.student],
        ["Others", data.visits.byPatientType.others.total],
        ...data.visits.byPatientType.others.breakdown.map((item) => [
          `  ${item.patientType}`,
          item.count,
        ]),
      ];
    }

    if (activeTab === "medicine") {
      return [
        ["Metric", "Value"],
        ["Total registered medicines", data.medicine.totalMedicines],
        ["Medicines with stock", data.medicine.medicinesWithStock],
        ["Medicines without stock", data.medicine.medicinesWithoutStock],
        ["Medicine dispensed", data.medicine.totalDispensed],
        ["Remaining stock", data.medicine.totalRemainingStock],
        ["Low-stock batches", data.medicine.lowStockBatches],
        ["Expiring batches", data.medicine.expiringBatches],
        [],
        ["Medicine", "Units dispensed"],
        ...data.medicine.usage.map((item) => [
          item.medicine,
          item.quantity,
        ]),
      ];
    }

    return [
      ["Metric", "Value"],
      ["Documents processed", data.ocr.totalProcessed],
      ["Average confidence", `${data.ocr.averageConfidence}%`],
      ["Documents with text changes", data.ocr.changedDocuments],
      ["Documents with unchanged text", data.ocr.unchangedDocuments],
      [],
      ["OCR status", "Documents"],
      ...data.ocr.statusBreakdown.map((item) => [
        item.status,
        item.count,
      ]),
      [],
      ["Processing method", "Documents"],
      ...data.ocr.processingMethods.map((item) => [
        item.method,
        item.count,
      ]),
    ];
  }, [activeTab, data]);

  // LOG REPORT EXPORT ACTIVITY

  async function logReportExport(format: "Excel" | "PDF") {
    try {
      const response = await fetch("/api/activity/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          format,
          resource: "Report",
        }),
      });

      if (!response.ok) {
        console.error(
          "[Klaro Export] Failed to save report export activity."
        );
      }
    } catch (error) {
      console.error(
        "[Klaro Export] Report activity logging error:",
        error
      );
    }
  }

  // EXPORT TO EXCEL

  const exportExcel = async () => {
    if (!data) return;

    setExportMenuOpen(false);

    try {
      const worksheet = XLSX.utils.aoa_to_sheet([
        [`Klaro ${reportTitle} Report`],
        [`Period: ${periodLabel(period)}`],
        [
          `Date range: ${formatDate(data.dateRange.start)} - ${formatDate(data.dateRange.end)}`,
        ],
        [],
        ...exportRows,
      ]);

      worksheet["!cols"] = [
        { wch: 30 },
        { wch: 22 },
        { wch: 20 },
        { wch: 20 },
        { wch: 20 },
        { wch: 24 },
        { wch: 24 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 18 },
        { wch: 22 },
        { wch: 18 },
        { wch: 22 },
        { wch: 24 },
      ];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, reportTitle);

      XLSX.writeFile(
        workbook,
        `Klaro-${activeTab}-Report-${period}.xlsx`
      );

      await logReportExport("Excel");
    } catch (error) {
      console.error(
        "[Klaro Export] Report Excel export failed:",
        error
      );

      alert("Unable to export the report to Excel.");
    }
  };

  // EXPORT TO PDF

  const exportPDF = async () => {
    if (!data) return;

    setExportMenuOpen(false);

    try {
      const pdf = new jsPDF();

      pdf.setFontSize(19);
      pdf.setTextColor(15, 47, 143);
      pdf.text("Reports", 14, 19);

      pdf.setFontSize(13);
      pdf.setTextColor(35, 45, 65);
      pdf.text(`${reportTitle} Report`, 14, 29);

      pdf.setFontSize(9);
      pdf.setTextColor(100, 110, 125);
      pdf.text(
        `${periodLabel(period)} | ${formatDate(data.dateRange.start)} - ${formatDate(data.dateRange.end)}`,
        14,
        37
      );

      if (activeTab === "visits") {
        const addSection = (
          title: string,
          head: string[],
          body: (string | number)[][],
          startY: number
        ) => {
          pdf.setFontSize(11);
          pdf.setTextColor(15, 47, 143);
          pdf.text(title, 14, startY);

          autoTable(pdf, {
            startY: startY + 3,
            head: [head],
            body: body.map((row) => row.map(String)),
            theme: "grid",
            headStyles: {
              fillColor: [30, 79, 216],
            },
            styles: {
              fontSize: 7,
              cellPadding: 2,
              overflow: "linebreak",
            },
            margin: { left: 14, right: 14 },
          });

          return (
            (pdf as jsPDF & {
              lastAutoTable?: { finalY: number };
            }).lastAutoTable?.finalY || startY + 12
          ) + 10;
        };

        let currentY = 44;

        currentY = addSection(
          "Visit Summary",
          ["Metric", "Value"],
          [
            ["Total visits", data.visits.total],
            ["Daily average", data.visits.dailyAverage],
          ],
          currentY
        );

        currentY = addSection(
          "Visits by Complaint",
          ["Complaint", "Visits"],
          data.visits.byComplaint.map((item) => [
            item.complaint,
            item.count,
          ]),
          currentY
        );

        currentY = addSection(
          "Medicine Given",
          ["Medicine", "Total Quantity", "Number of Visits"],
          data.visits.medicinesGiven.map((item) => [
            item.medicine,
            item.quantity,
            item.visits,
          ]),
          currentY
        );

        currentY = addSection(
          "Informed Teachers / Advisers and Guardians",
          ["Category", "Visits", "Percentage"],
          [
            [
              "Adviser informed",
              data.visits.informed.adviser.count,
              `${data.visits.informed.adviser.percentage}%`,
            ],
            [
              "Guardian informed",
              data.visits.informed.guardian.count,
              `${data.visits.informed.guardian.percentage}%`,
            ],
          ],
          currentY
        );

        addSection(
          "Visits by Patient Type",
          ["Patient Type", "Visits"],
          [
            ["Student", data.visits.byPatientType.student],
            ["Others", data.visits.byPatientType.others.total],
            ...data.visits.byPatientType.others.breakdown.map((item) => [
              `  ${item.patientType}`,
              item.count,
            ]),
          ],
          currentY
        );
      } else {
        const body = exportRows
          .filter((row) => row.length === 2)
          .map((row) => [String(row[0]), String(row[1])]);

        autoTable(pdf, {
          startY: 44,
          head: [["Report details", "Value"]],
          body,
          theme: "grid",
          headStyles: {
            fillColor: [30, 79, 216],
          },
          styles: {
            fontSize: 9,
            cellPadding: 3,
          },
          margin: { left: 14, right: 14 },
        });
      }

      pdf.save(`Klaro-${activeTab}-Report-${period}.pdf`);

      await logReportExport("PDF");
    } catch (error) {
      console.error(
        "[Klaro Export] Report PDF export failed:",
        error
      );

      alert("Unable to export the report to PDF.");
    }
  };

  const patientCards = data
    ? [
        {
          title: "Total Registered Patients",
          value: formatNumber(data.patients.total),
          subtitle: "active patients",
          icon: Users,
        },
        {
          title: "With health record",
          value: formatNumber(data.patients.withDocuments),
          subtitle: "scanned",
          icon: FileCheck,
        },
        {
          title: "Missing record",
          value: formatNumber(data.patients.withoutDocuments),
          subtitle: "to scan",
          icon: UserMinus,
        },
        {
          title: "Archived",
          value: formatNumber(data.patients.archived),
          subtitle: "restorable",
          icon: Users,
        },
      ]
    : [];

  const visitCards = data
    ? [
        {
          title: "Total visits",
          value: formatNumber(data.visits.total),
          subtitle: periodLabel(period).toLowerCase(),
          icon: Stethoscope,
        },
        {
          title: "Daily average",
          value: data.visits.dailyAverage.toFixed(2),
          subtitle: "visits per calendar day",
          icon: TrendingUp,
        },
        {
          title: "Top complaint",
          value: data.visits.byComplaint[0]?.complaint || "—",
          subtitle: data.visits.byComplaint[0]
            ? `${formatNumber(data.visits.byComplaint[0].count)} visits`
            : "No complaint data",
          icon: Activity,
        },
        {
          title: "Most given medicine",
          value: data.visits.medicinesGiven[0]?.medicine || "—",
          subtitle: data.visits.medicinesGiven[0]
            ? `${formatNumber(data.visits.medicinesGiven[0].quantity)} units given`
            : "No medicine given",
          icon: Pill,
        },
      ]
    : [];

  const visitTopComplaint = data?.visits.byComplaint[0]?.complaint;

  const medicineCards = data
    ? [
        {
          title: "Total medicines",
          value: formatNumber(data.medicine.totalMedicines),
          subtitle: "registered in inventory",
          icon: Package,
        },
        {
          title: "Medicines with stock",
          value: formatNumber(data.medicine.medicinesWithStock),
          subtitle: "registered medicines",
          icon: CheckCircle2,
        },
        {
          title: "Medicines without stock",
          value: formatNumber(data.medicine.medicinesWithoutStock),
          subtitle: "need restocking",
          icon: AlertTriangle,
        },
        {
          title: "Medicine dispensed",
          value: formatNumber(data.medicine.totalDispensed),
          subtitle: periodLabel(period).toLowerCase(),
          icon: Pill,
        },
      ]
    : [];

  const ocrCards = data
    ? [
        {
          title: "Documents processed",
          value: formatNumber(data.ocr.totalProcessed),
          subtitle: periodLabel(period).toLowerCase(),
          icon: ScanText,
        },
        {
          title: "Average confidence",
          value: `${data.ocr.averageConfidence.toFixed(2)}%`,
          subtitle: "average OCR confidence",
          icon: TrendingUp,
        },
        {
          title: "Reviewed",
          value: formatNumber(data.ocr.changedDocuments),
          subtitle: "original and corrected text differ",
          icon: CheckCircle2,
        },
        {
          title: "Unreviewed",
          value: formatNumber(data.ocr.unchangedDocuments),
          subtitle: "original and corrected text match",
          icon: FileCheck,
        },
      ]
    : [];

  const cards =
    activeTab === "patients"
      ? patientCards
      : activeTab === "visits"
        ? visitCards
        : activeTab === "medicine"
          ? medicineCards
          : ocrCards;

  const monthText = data ? formatMonth(data.dateRange.start) : "";

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  return (
    <AppLayout>
      <div className="min-h-screen bg-[#F7F9FC] px-4 py-7 sm:px-6 sm:py-8 lg:px-8">
        <div className="mx-auto max-w-[1500px] space-y-5">
          {/* HEADER */}

          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-[#0F2F8F]">
                Reports
              </h1>

              <p className="mt-1 text-[15px] text-[#4A607D]">
                Review clinic activity and export it for your records.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="report-period" className="sr-only">
                Date range
              </label>

              <select
                id="report-period"
                value={period}
                onChange={(event) =>
                  setPeriod(event.target.value as Period)
                }
                className="h-11 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-medium text-[#0F172A] outline-none transition focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC]"
              >
                <option value="month">This month</option>
                <option value="week">This week</option>
                <option value="today">Today</option>
              </select>

              {/* EXPORT DROPDOWN */}

              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setExportMenuOpen((previous) => !previous)
                  }
                  disabled={!data || loading}
                  aria-haspopup="true"
                  aria-expanded={exportMenuOpen}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-4 text-sm font-semibold text-white shadow-[0_2px_6px_rgba(30,79,216,0.28)] transition hover:bg-[#1944C5] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Export
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${
                      exportMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {exportMenuOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close export menu"
                      className="fixed inset-0 z-10 cursor-default"
                      onClick={() => setExportMenuOpen(false)}
                    />

                    <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-lg border border-[#E3EBF5] bg-white py-1 shadow-lg">
                      <button
                        type="button"
                        onClick={exportExcel}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-[#334155] transition hover:bg-[#F1F6FC]"
                      >
                        <FileSpreadsheet
                          size={17}
                          className="text-[#1B6B3D]"
                        />
                        Export Excel
                      </button>

                      <button
                        type="button"
                        onClick={exportPDF}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-[#334155] transition hover:bg-[#F1F6FC]"
                      >
                        <FileDown
                          size={17}
                          className="text-[#1E4FD8]"
                        />
                        Export PDF
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* TABS */}

          <div
            role="tablist"
            aria-label="Report categories"
            className="flex w-fit max-w-full gap-1.5 overflow-x-auto rounded-[10px] border border-[#E1E7EF] bg-white p-1.5"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-[42px] shrink-0 rounded-lg border-0 px-[18px] text-sm font-bold transition ${
                    selected
                      ? "bg-[#1E4FD8] text-white"
                      : "bg-transparent text-[#334155] hover:bg-[#F1F5F9]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* LOADING */}

          {loading && (
            <div className="flex min-h-[350px] flex-col items-center justify-center gap-3">
              <Loader2
                size={34}
                className="animate-spin text-[#1E4FD8]"
              />

              <p className="text-sm text-[#64748B]">
                Loading {reportTitle.toLowerCase()} report...
              </p>
            </div>
          )}

          {/* ERROR */}

          {!loading && error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-7 text-center">
              <AlertTriangle
                size={30}
                className="mx-auto mb-3 text-red-500"
              />

              <h2 className="font-semibold text-red-800">
                Unable to load reports
              </h2>

              <p className="mt-1 text-sm text-red-700">
                {error}
              </p>

              <button
                type="button"
                onClick={fetchReports}
                className="mt-4 rounded-lg bg-[#1E4FD8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1944C5]"
              >
                Try again
              </button>
            </div>
          )}

          {/* REPORT CONTENT */}

          {!loading && !error && data && (
            <>
              {/* SUMMARY CARDS */}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                {cards.map((card) => (
                  <SummaryCard key={card.title} {...card} />
                ))}
              </div>

              {/* PATIENTS */}

              {activeTab === "patients" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-4">
                    <div className="min-w-0 flex-[2_1_460px]">
                      <ReportPanel title="Registered patients">
                        <DataTable
                          headers={[
                            "Program",
                            "Patients",
                            "Share",
                            "Records",
                          ]}
                          rows={data.patients.byProgram.map((item) => {
                            const share =
                              data.patients.total > 0
                                ? Math.round(
                                    (item.count / data.patients.total) * 100
                                  )
                                : 0;

                            return [
                              <span className="font-semibold" key="program">
                                {item.program}
                              </span>,
                              formatNumber(item.count),
                              `${share}%`,
                              <StatusBadge
                                key="status"
                                label="Complete"
                                type="green"
                              />,
                            ];
                          })}
                        />
                      </ReportPanel>
                    </div>

                    <div className="min-w-0 flex-[1_1_380px]">
                      <ReportPanel
                        title="Patients by program"
                        subtitle="Active registered patients grouped by program"
                      >
                        <HorizontalBars
                          items={data.patients.byProgram}
                          labelKey="program"
                          valueKey="count"
                        />
                      </ReportPanel>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <ReportPanel
                      title="Patients by year level"
                      subtitle="Active patients grouped by year level"
                      compact
                    >
                      <HorizontalBars
                        items={data.patients.byYearLevel}
                        labelKey="yearLevel"
                        valueKey="count"
                        color="bg-[#218779]"
                      />
                    </ReportPanel>

                    <ReportPanel
                      title="Patients by gender"
                      subtitle="Active patients grouped by gender"
                      compact
                    >
                      <HorizontalBars
                        items={data.patients.byGender}
                        labelKey="gender"
                        valueKey="count"
                        color="bg-[#7C5CC4]"
                      />
                    </ReportPanel>

                    <ReportPanel
                      title="Others"
                      subtitle="Non-student patients by category"
                      compact
                    >
                      <HorizontalBars
                        items={data.patients.byType}
                        labelKey="patientType"
                        valueKey="count"
                        color="bg-[#D18A35]"
                      />
                    </ReportPanel>
                  </div>
                </div>
              )}

              {/* VISITS */}

              {activeTab === "visits" && (
                <div className="space-y-4">
                  {/* ROW 1: THREE CARDS SIDE BY SIDE */}

                  <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
                    <ReportPanel
                      title="Visits by complaint"
                      subtitle="Recorded complaints during the selected period"
                      compact
                    >
                      <HorizontalBars
                        items={data.visits.byComplaint}
                        labelKey="complaint"
                        valueKey="count"
                      />
                    </ReportPanel>

                    <ReportPanel
                      title="Adviser / teacher informed"
                      subtitle="Visits where the adviser or teacher was informed"
                      compact
                    >
                      <p className="text-3xl font-extrabold text-[#0F2F8F]">
                        {data.visits.informed.adviser.percentage.toFixed(2)}%
                      </p>

                      <p className="mt-1 text-sm text-[#64748B]">
                        {formatNumber(data.visits.informed.adviser.count)} of{" "}
                        {formatNumber(data.visits.total)} visits
                      </p>

                      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-[#E8F0F9]">
                        <div
                          className="h-full rounded-full bg-[#1E4FD8]"
                          style={{
                            width: `${data.visits.informed.adviser.percentage}%`,
                          }}
                        />
                      </div>
                    </ReportPanel>

                    <ReportPanel
                      title="Guardian informed"
                      subtitle="Visits where the guardian was informed"
                      compact
                    >
                      <p className="text-3xl font-extrabold text-[#218779]">
                        {data.visits.informed.guardian.percentage.toFixed(2)}%
                      </p>

                      <p className="mt-1 text-sm text-[#64748B]">
                        {formatNumber(data.visits.informed.guardian.count)} of{" "}
                        {formatNumber(data.visits.total)} visits
                      </p>

                      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-[#E8F0F9]">
                        <div
                          className="h-full rounded-full bg-[#218779]"
                          style={{
                            width: `${data.visits.informed.guardian.percentage}%`,
                          }}
                        />
                      </div>
                    </ReportPanel>
                  </div>

                  {/* ROW 2: MEDICINE GIVEN - FULL WIDTH */}

                  <ReportPanel
                    title="Medicine given"
                    subtitle="Medicines administered during clinic visits"
                  >
                    <DataTable
                      headers={[
                        "Medicine",
                        "Total quantity given",
                        "Number of visits",
                      ]}
                      rows={data.visits.medicinesGiven.map((item) => [
                        <span
                          key="medicine"
                          className="font-semibold"
                        >
                          {item.medicine}
                        </span>,
                        formatNumber(item.quantity),
                        formatNumber(item.visits),
                      ])}
                    />
                  </ReportPanel>

                  {/* ROW 3: VISITS BY PATIENT TYPE - FULL WIDTH */}

                  <ReportPanel
                    title="Visits by patient type"
                    subtitle="Student visits and the breakdown of Others"
                  >
                    <div className="space-y-5">
                      {/* STUDENT */}

                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-semibold text-[#0F172A]">
                            Student
                          </span>

                          <span className="font-bold text-[#0F172A]">
                            {formatNumber(data.visits.byPatientType.student)}
                          </span>
                        </div>

                        <div className="h-[10px] overflow-hidden rounded-full bg-[#E8F0F9]">
                          <div
                            className="h-full rounded-full bg-[#1E4FD8]"
                            style={{
                              width: `${
                                data.visits.total > 0
                                  ? (data.visits.byPatientType.student /
                                      data.visits.total) *
                                    100
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* OTHERS */}

                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <span className="font-semibold text-[#0F172A]">
                            Others
                          </span>

                          <span className="font-bold text-[#0F172A]">
                            {formatNumber(
                              data.visits.byPatientType.others.total
                            )}
                          </span>
                        </div>

                        <div className="ml-4 space-y-3 border-l-2 border-[#E3EBF5] pl-4">
                          {data.visits.byPatientType.others.breakdown.map(
                            (item) => (
                              <div key={item.patientType}>
                                <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                                  <span className="text-[#475569]">
                                    {item.patientType}
                                  </span>

                                  <span className="font-semibold text-[#0F172A]">
                                    {formatNumber(item.count)}
                                  </span>
                                </div>

                                <div className="h-2 overflow-hidden rounded-full bg-[#E8F0F9]">
                                  <div
                                    className="h-full rounded-full bg-[#D18A35]"
                                    style={{
                                      width: `${
                                        data.visits.byPatientType.others
                                          .total > 0
                                          ? (item.count /
                                              data.visits.byPatientType.others
                                                .total) *
                                            100
                                          : 0
                                      }%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  </ReportPanel>

                  {/* ROW 4: COMPLAINT BREAKDOWN - FULL WIDTH */}

                  <ReportPanel
                    title="Complaint breakdown"
                    subtitle="Visit count and share by recorded complaint"
                  >
                    <DataTable
                      headers={[
                        "Complaint",
                        "Visits",
                        "Share",
                      ]}
                      rows={data.visits.byComplaint.map((item) => {
                        const share =
                          data.visits.total > 0
                            ? (
                                (item.count / data.visits.total) *
                                100
                              ).toFixed(2)
                            : "0.00";

                        return [
                          <span
                            className="font-semibold"
                            key="complaint"
                          >
                            {item.complaint}
                          </span>,
                          formatNumber(item.count),
                          `${share}%`,
                        ];
                      })}
                    />

                    {visitTopComplaint && (
                      <p className="mt-3 text-xs text-[#64748B]">
                        Most frequent complaint: {visitTopComplaint}.
                      </p>
                    )}
                  </ReportPanel>
                </div>
              )}

              {/* MEDICINE */}

              {activeTab === "medicine" && (
                <div className="space-y-4">
                  {/* ROW 1: STOCK USED AND MEDICINE STATUS SIDE BY SIDE */}

                  <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
                    <ReportPanel
                      title="Stock used by medicine"
                      subtitle={`${periodLabel(period)} · ${monthText}`}
                      compact
                    >
                      <HorizontalBars
                        items={data.medicine.usage}
                        labelKey="medicine"
                        valueKey="quantity"
                        color="bg-[#218779]"
                      />
                    </ReportPanel>

                    <ReportPanel
                      title="Medicine status"
                      subtitle="Current inventory alerts and most-used medicine"
                      compact
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#F3DFD8] bg-[#FFF7F5] px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <AlertTriangle
                              size={17}
                              className="shrink-0 text-[#A1271B]"
                            />

                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#A1271B]">
                                Low stock
                              </p>

                              <p className="text-[11px] text-[#8B4A43]">
                                Batches below stock threshold
                              </p>
                            </div>
                          </div>

                          <p className="shrink-0 text-xl font-extrabold text-[#A1271B]">
                            {formatNumber(data.medicine.lowStockBatches)}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#F5E6C7] bg-[#FFFBEB] px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <Clock
                              size={17}
                              className="shrink-0 text-[#A16207]"
                            />

                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#A16207]">
                                Expiring in 30 days
                              </p>

                              <p className="text-[11px] text-[#8A641E]">
                                Batches to check
                              </p>
                            </div>
                          </div>

                          <p className="shrink-0 text-xl font-extrabold text-[#A16207]">
                            {formatNumber(data.medicine.expiringBatches)}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#D5EBDD] bg-[#F0F9F3] px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <Package
                              size={17}
                              className="shrink-0 text-[#1B6B3D]"
                            />

                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#1B6B3D]">
                                Most used
                              </p>

                              <p className="truncate text-[11px] text-[#477A59]">
                                {data.medicine.usage[0]
                                  ? `${formatNumber(data.medicine.usage[0].quantity)} medicine dispensed`
                                  : "No dispensing data"}
                              </p>
                            </div>
                          </div>

                          <p className="max-w-[55%] truncate text-right text-sm font-extrabold text-[#1B6B3D]">
                            {data.medicine.usage[0]?.medicine || "—"}
                          </p>
                        </div>
                      </div>
                    </ReportPanel>
                  </div>

                  {/* ROW 2: MEDICINE USAGE - FULL WIDTH */}

                  <ReportPanel
                    title="Medicine usage"
                    subtitle="Dispensed quantities during the selected period"
                  >
                    <DataTable
                      headers={["Medicine", "Used"]}
                      rows={data.medicine.usage.map((item) => [
                        <span
                          className="font-semibold"
                          key="medicine"
                        >
                          {item.medicine}
                        </span>,
                        formatNumber(item.quantity),
                      ])}
                    />

                    {/* CURRENT INVENTORY SUMMARY */}

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-lg bg-[#F7F9FC] p-3">
                        <p className="text-xs text-[#64748B]">
                          Total registered medicines
                        </p>

                        <p className="mt-1 text-xl font-bold text-[#0F2F8F]">
                          {formatNumber(data.medicine.totalMedicines)}
                        </p>
                      </div>

                      <div className="rounded-lg bg-[#F7F9FC] p-3">
                        <p className="text-xs text-[#64748B]">
                          Remaining units in inventory
                        </p>

                        <p className="mt-1 text-xl font-bold text-[#0F2F8F]">
                          {formatNumber(
                            data.medicine.totalRemainingStock
                          )}
                        </p>
                      </div>

                      <div className="rounded-lg border border-[#D5EBDD] bg-[#F0F9F3] p-3">
                        <p className="text-xs font-medium text-[#1B6B3D]">
                          Medicines with stock
                        </p>

                        <p className="mt-1 text-xl font-bold text-[#1B6B3D]">
                          {formatNumber(
                            data.medicine.medicinesWithStock
                          )}
                          <span className="ml-1 text-sm font-medium">
                            / {formatNumber(data.medicine.totalMedicines)}
                          </span>
                        </p>
                      </div>

                      <div className="rounded-lg border border-[#F3DFD8] bg-[#FFF7F5] p-3">
                        <p className="text-xs font-medium text-[#A1271B]">
                          Medicines without stock
                        </p>

                        <p className="mt-1 text-xl font-bold text-[#A1271B]">
                          {formatNumber(
                            data.medicine.medicinesWithoutStock
                          )}
                          <span className="ml-1 text-sm font-medium">
                            / {formatNumber(data.medicine.totalMedicines)}
                          </span>
                        </p>
                      </div>
                    </div>
                  </ReportPanel>
                </div>
              )}

              {/* OCR */}

              {activeTab === "ocr" && (
                <div className="flex flex-wrap gap-4">
                  <div className="min-w-0 flex-[1_1_380px]">
                    <ReportPanel
                      title="OCR result status"
                      subtitle={`${periodLabel(period)} · ${monthText}`}
                    >
                      <HorizontalBars
                        items={data.ocr.statusBreakdown}
                        labelKey="status"
                        valueKey="count"
                        color="bg-[#218779]"
                      />

                      <div className="mt-6 border-t border-[#E3EBF5] pt-4">
                        <h3 className="mb-4 text-sm font-semibold text-[#0F172A]">
                          Original vs. corrected text
                        </h3>

                        <div className="space-y-4">
                          <div>
                            <div className="mb-1 flex justify-between text-sm">
                              <span className="text-[#64748B]">
                                Reviewed
                              </span>

                              <strong className="text-[#0F172A]">
                                {formatNumber(data.ocr.changedDocuments)}
                              </strong>
                            </div>

                            <div className="h-2.5 overflow-hidden rounded-full bg-[#E8F0F9]">
                              <div
                                className="h-full rounded-full bg-[#218779]"
                                style={{
                                  width: `${
                                    data.ocr.totalProcessed > 0
                                      ? (data.ocr.changedDocuments /
                                          data.ocr.totalProcessed) *
                                        100
                                      : 0
                                  }%`,
                                }}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="mb-1 flex justify-between text-sm">
                              <span className="text-[#64748B]">
                                Unreviewed
                              </span>

                              <strong className="text-[#0F172A]">
                                {formatNumber(data.ocr.unchangedDocuments)}
                              </strong>
                            </div>

                            <div className="h-2.5 overflow-hidden rounded-full bg-[#E8F0F9]">
                              <div
                                className="h-full rounded-full bg-[#1E4FD8]"
                                style={{
                                  width: `${
                                    data.ocr.totalProcessed > 0
                                      ? (data.ocr.unchangedDocuments /
                                          data.ocr.totalProcessed) *
                                        100
                                      : 0
                                  }%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </ReportPanel>
                  </div>

                  <div className="min-w-0 flex-[2_1_460px]">
                    <ReportPanel
                      title="Documents scanned"
                      subtitle="OCR documents grouped by processing method"
                    >
                      <DataTable
                        headers={[
                          "Processing method",
                          "Documents",
                          "Result",
                        ]}
                        rows={data.ocr.processingMethods.map((item) => [
                          <span
                            className="font-semibold"
                            key="method"
                          >
                            {item.method}
                          </span>,
                          formatNumber(item.count),
                          <StatusBadge
                            key="result"
                            label="Processed"
                            type="green"
                          />,
                        ])}
                      />

                      <div className="mt-5 rounded-lg bg-[#F7F9FC] p-4">
                        <p className="text-sm font-medium text-[#64748B]">
                          Average OCR confidence
                        </p>

                        <p className="mt-1 text-3xl font-bold text-[#0F2F8F]">
                          {data.ocr.averageConfidence.toFixed(2)}%
                        </p>
                      </div>

                      <p className="mt-3 text-xs text-[#64748B]">
                        Word-level confidence categories and manual review
                        counts are not available in the currently saved
                        report data.
                      </p>
                    </ReportPanel>
                  </div>
                </div>
              )}

              {/* FOOTER */}

              <div className="flex flex-col justify-between gap-2 border-t border-[#E1E7EF] pt-4 text-xs text-[#8290A5] sm:flex-row">
                <p>Klaro Clinic Records Management System</p>

                <p>
                  Report generated:{" "}
                  {new Date().toLocaleString("en-PH")}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
