"use client";

import { MEDICINE_DICTIONARY } from "@/lib/medicine-dictionary";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import LoadingScreen from "@/components/LoadingScreen";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Menu,
  Plus,
  Search,
  X,
  ClipboardList,
  ScanLine,
  Upload,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ChevronDown,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Filter,
  FileSpreadsheet,
  FileDown,
} from "lucide-react";

type Patient = {
  id: number;
  studentId: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  grade: string | null;
  section: string | null;
};

type VisitationRecord = {
  id: number;
  patientId: number | null;
  visitorName: string | null;
  visitDate: string;
  timeIn: string;
  courseYearBlock: string | null;
  complaint: string | null;
  signature: string | null;
  medicineGiven: string | null;
  quantity: string | null;
  adviserInformed: string;
  adviserName: string | null;
  guardianInformed: string;
  guardianName?: string | null;
  finalEvaluation: string | null;
  timeOut: string | null;
  nod: string | null;
  patient: Patient | null;
};

type VisitationForm = {
  patientId: string;
  visitorName: string;
  date: string;
  time: string;
  course: string;
  complaint: string;
  signature: string;
  medicineGiven: string;
  qty: string;
  adviserInformed: string;
  adviserName: string;
  guardianInformed: string;
  guardianName: string;
  finalEvaluation: string;
  timeOut: string;
  nod: string;
};

type OcrFieldConfidence = {
  confidence: number | null;
  status: "HIGH" | "MODERATE" | "NEEDS_REVIEW" | "MISSING";
  flagged: boolean;
};

type OcrVisitationEntry = {
  date: string;
  time: string;
  full_name: string;
  course_year_block_staff_faculty: string;
  complaint: string;
  medicine_given: string;
  quantity: string;
  adviser_informed: string;
  guardian_informed: string;
  final_evaluation: string;
  time_out: string;
  nod: string;
};

type OcrVisitationRecord = {
  document_type: string;
  entries: OcrVisitationEntry[];
  field_confidence: Record<string, OcrFieldConfidence>[];
  unmapped_ocr_text: string[];
  table_detection: {
    column_boundaries: number[];
    row_boundaries: number[];
    physical_columns_detected: number;
    data_rows_detected: number;
    image_width: number;
    image_height: number;
  };
};

type OcrVisitationReviewEntry = OcrVisitationEntry & {
  patientId: string;
  visitorName: string;
  visitorType: "registered" | "unregistered";
};

const emptyForm: VisitationForm = {
  patientId: "",
  visitorName: "",
  date: "",
  time: "",
  course: "",
  complaint: "",
  signature: "",
  medicineGiven: "",
  qty: "",
  adviserInformed: "No",
  adviserName: "",
  guardianInformed: "No",
  guardianName: "",
  finalEvaluation: "",
  timeOut: "",
  nod: "",
};

const fieldClass =
  "w-full rounded-lg border border-[#E1E7EF] bg-[#F7F9FC] px-3 py-2.5 text-sm text-[#0F172A] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-blue-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:focus:ring-blue-900";

const tableBorder = "border-[#94A3B8] dark:border-gray-600";

// Every data cell has the same fixed height and consistent padding.
// Overflowing content is clipped instead of changing the cell dimensions.
const tableCellClass = `h-12 border px-3 py-3 text-xs text-center align-middle ${tableBorder}`;

// Values stay on one line and are truncated with an ellipsis.
const cellValueClass = "block w-full truncate text-center";

// Pagination settings
const RECORDS_PER_PAGE = 7;

type VisitationFilterKey =
  | "visitDate"
  | "timeIn"
  | "fullName"
  | "courseYearBlock"
  | "complaint"
  | "medicineGiven"
  | "quantity"
  | "adviserInformed"
  | "guardianInformed"
  | "finalEvaluation"
  | "timeOut"
  | "nod";

type VisitationFilters = Partial<Record<VisitationFilterKey, string>>;
type SortDirection = "asc" | "desc";
type SortConfig = { key: VisitationFilterKey; direction: SortDirection } | null;

const TEXT_FILTERS: Partial<Record<VisitationFilterKey, string>> = {
  fullName: "Fullname",
  courseYearBlock: "Course / Yr / Bloc / Staff / Faculty",
  complaint: "Complaint",
  finalEvaluation: "Final Evaluation",
  nod: "N.O.D.",
};

// Special value used internally for the Others dropdown option.
const OTHER_COURSE_YEAR_BLOCK_FILTER = "__OTHERS__";

// Dropdown options for the Course / Yr / Bloc / Staff / Faculty column.
const COURSE_YEAR_BLOCK_FILTER_OPTIONS = [
  "BSIS",
  "BSAIS",
  "BSE",
  "BSA",
  "BSTM",
  "BSCRIM",
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Bloc 1",
  "Bloc 2",
  "Bloc 3",
  "Bloc 4",
  "Staff",
  "Faculty",
  OTHER_COURSE_YEAR_BLOCK_FILTER,
];

// Known course, year, and block categories.
// Staff, Faculty, and custom values are intentionally excluded.
const KNOWN_COURSE_YEAR_BLOCK_CATEGORIES = [
  "BSIS",
  "BSAIS",
  "BSE",
  "BSA",
  "BSTM",
  "BSCRIM",
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Bloc 1",
  "Bloc 2",
  "Bloc 3",
  "Bloc 4",
];

// Match a complete category instead of a partial word.
// This prevents BSA from matching BSAIS.
function matchesCourseYearBlockCategory(
  text: string,
  category: string
) {
  const escapedCategory = category.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );

  const pattern = new RegExp(
    `(^|[^a-z0-9])${escapedCategory}([^a-z0-9]|$)`,
    "i"
  );

  return pattern.test(text);
}

const ocrFields: {
  key: keyof OcrVisitationEntry;
  label: string;
}[] = [
  { key: "date", label: "Date" },
  { key: "time", label: "Time In" },
  { key: "full_name", label: "Full Name" },
  {
    key: "course_year_block_staff_faculty",
    label: "Course / Year / Block / Staff / Faculty",
  },
  { key: "complaint", label: "Complaint" },
  { key: "medicine_given", label: "Medicine Given" },
  { key: "quantity", label: "Quantity" },
  { key: "adviser_informed", label: "Adviser Informed" },
  { key: "guardian_informed", label: "Guardian Informed" },
  { key: "final_evaluation", label: "Final Evaluation" },
  { key: "time_out", label: "Time Out" },
  { key: "nod", label: "N.O.D." },
];

function convertOcrDateToISO(value: string) {
  const trimmed = value.trim();

  if (!trimmed) return "";

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);

  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const date = new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day))
    );

    if (
      date.getUTCFullYear() === Number(year) &&
      date.getUTCMonth() === Number(month) - 1 &&
      date.getUTCDate() === Number(day)
    ) {
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }

    return "";
  }

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);

  if (!slashMatch) return "";

  const [, month, day, year] = slashMatch;
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  const yearNumber = Number(year);

  const date = new Date(
    Date.UTC(yearNumber, monthNumber - 1, dayNumber)
  );

  if (
    date.getUTCFullYear() !== yearNumber ||
    date.getUTCMonth() !== monthNumber - 1 ||
    date.getUTCDate() !== dayNumber
  ) {
    return "";
  }

  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function convertOcrTime(value: string) {
  const trimmed = value.trim().toUpperCase();

  if (!trimmed) return "";

  const twentyFourHourMatch = trimmed.match(
    /^(\d{1,2}):(\d{2})(?::\d{2})?$/
  );

  if (twentyFourHourMatch) {
    const hours = Number(twentyFourHourMatch[1]);
    const minutes = Number(twentyFourHourMatch[2]);

    if (hours > 23 || minutes > 59) return "";

    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  const twelveHourMatch = trimmed.match(
    /^(\d{1,2}):(\d{2})\s*(AM|PM)$/
  );

  if (twelveHourMatch) {
    let hours = Number(twelveHourMatch[1]);
    const minutes = Number(twelveHourMatch[2]);
    const period = twelveHourMatch[3];

    if (hours < 1 || hours > 12 || minutes > 59) return "";

    if (period === "AM" && hours === 12) hours = 0;
    if (period === "PM" && hours !== 12) hours += 12;

    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  return "";
}

function normalizeYesNo(value: string) {
  const normalized = value.trim().toLowerCase();

  if (["yes", "y", "✓", "✔"].includes(normalized)) return "Yes";
  if (["no", "n"].includes(normalized)) return "No";
  if (["n/a", "na", "not applicable"].includes(normalized)) return "N/A";

  return "No";
}

function findMedicineMatch(ocrName: string): string {
  const normalizedOcrName = ocrName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  if (!normalizedOcrName) return "";

  const exactMatch = MEDICINE_DICTIONARY.find(
    (medicine) => medicine.toLowerCase() === normalizedOcrName
  );

  if (exactMatch) return exactMatch;

  const normalizeMedicineName = (name: string) =>
    name
      .toLowerCase()
      .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();

  const normalizedBaseName =
    normalizeMedicineName(normalizedOcrName);

  const matches = MEDICINE_DICTIONARY.filter(
    (medicine) =>
      normalizeMedicineName(medicine) === normalizedBaseName
  );

  return matches.length === 1 ? matches[0] : "";
}

function getConfidenceClass(status?: OcrFieldConfidence["status"]) {
  switch (status) {
    case "HIGH":
      return "bg-green-100 text-[#1F7A44] dark:bg-green-950/40 dark:text-green-300";
    case "MODERATE":
      return "bg-yellow-100 text-[#8A6100] dark:bg-yellow-950/40 dark:text-yellow-300";
    case "NEEDS_REVIEW":
      return "bg-red-100 text-[#B42318] dark:bg-red-950/40 dark:text-red-300";
    case "MISSING":
    default:
      return "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400";
  }
}

function getConfidenceLabel(confidence?: OcrFieldConfidence) {
  if (!confidence) return "Not available";

  if (confidence.confidence === null) {
    return confidence.status.replaceAll("_", " ");
  }

  return `${confidence.status.replaceAll("_", " ")} · ${confidence.confidence.toFixed(1)}%`;
}

// REDACT NAMES FOR EXPORTED FILES
function redactName(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => {
      if (part.length === 1) return part;

      return part[0].toUpperCase() + "•".repeat(part.length - 1);
    })
    .join(" ");
}

function VisitationLogContent() {
  const searchParams = useSearchParams();
  const patientIdFromUrl = searchParams.get("patientId");

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [records, setRecords] = useState<VisitationRecord[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [columnFilters, setColumnFilters] = useState<VisitationFilters>({});
  const [activeFilter, setActiveFilter] = useState<VisitationFilterKey | null>(null);
  const [filterPosition, setFilterPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [sortConfig, setSortConfig] = useState<SortConfig>(null);

  const [currentPage, setCurrentPage] = useState(1);

  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [visitorType, setVisitorType] = useState<
    "registered" | "unregistered"
  >("registered");

  const [isLoading, setIsLoading] = useState(true);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState("");
  const [error, setError] = useState("");

  const [showOcrModal, setShowOcrModal] = useState(false);
  const [isOcrProcessing, setIsOcrProcessing] = useState(false);
  const [isOcrSaving, setIsOcrSaving] = useState(false);
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrRecord, setOcrRecord] =
    useState<OcrVisitationRecord | null>(null);
  const [ocrEntries, setOcrEntries] = useState<
    OcrVisitationReviewEntry[]
  >([]);
  const [selectedOcrEntries, setSelectedOcrEntries] = useState<number[]>([]);
  const [ocrError, setOcrError] = useState("");
  const [ocrSuccess, setOcrSuccess] = useState("");

  const getPatientName = (patient: Patient | null) =>
    patient
      ? [
          patient.firstName,
          patient.middleName,
          patient.lastName,
        ]
          .filter(Boolean)
          .join(" ")
      : "";

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError("");

    try {
      const [patientsResponse, recordsResponse] = await Promise.all([
        fetch("/api/patients", { cache: "no-store" }),
        fetch("/api/visitation-logs", { cache: "no-store" }),
      ]);

      const patientsData = await patientsResponse.json();
      const recordsData = await recordsResponse.json();

      if (!patientsResponse.ok) {
        throw new Error(
          patientsData.message || "Failed to load patients."
        );
      }

      if (!recordsResponse.ok) {
        throw new Error(
          recordsData.message || "Failed to load visitation records."
        );
      }

      setPatients(
        Array.isArray(patientsData)
          ? patientsData
          : patientsData.patients || []
      );

      setRecords(Array.isArray(recordsData) ? recordsData : []);
    } catch (err) {
      console.error("Load visitation data error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to load visitation data."
      );
    } finally {
      setIsLoading(false);
      setIsInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  useEffect(() => {
    if (!patientIdFromUrl || patients.length === 0) return;

    const selectedPatient = patients.find(
      (patient) => patient.id === Number(patientIdFromUrl)
    );

    if (!selectedPatient) return;

    queueMicrotask(() => {
      setVisitorType("registered");

      setForm((previous) => ({
        ...previous,
        patientId: String(selectedPatient.id),
        visitorName: "",
      }));

      setIsModalOpen(true);
    });
  }, [patientIdFromUrl, patients]);

  useEffect(() => {
    if (!saveSuccess) return;

    const timeout = window.setTimeout(() => {
      setSaveSuccess("");
    }, 1000);

    return () => window.clearTimeout(timeout);
  }, [saveSuccess]);

  const medicineFilterOptions = useMemo(
    () => Array.from(
      new Set(records.map((record) => record.medicineGiven?.trim()).filter(Boolean) as string[])
    ).sort((a, b) => a.localeCompare(b)),
    [records]
  );

  const filteredRecords = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    const filtered = records.filter((record) => {
      const patientName = getPatientName(record.patient) || record.visitorName || "";
      const searchValues = [
        patientName,
        record.patient?.studentId || "",
        record.courseYearBlock || "",
        record.complaint || "",
        record.medicineGiven || "",
        record.nod || "",
        record.finalEvaluation || "",
        record.adviserName || "",
      ];

      if (search && !searchValues.some((value) => value.toLowerCase().includes(search))) return false;

      const valueFor = (key: VisitationFilterKey): string => {
        switch (key) {
          case "visitDate": return record.visitDate?.slice(0, 10) || "";
          case "timeIn": return record.timeIn || "";
          case "fullName": return patientName;
          case "courseYearBlock": return record.courseYearBlock || "";
          case "complaint": return record.complaint || "";
          case "medicineGiven": return record.medicineGiven || "";
          case "quantity": return record.quantity || "";
          case "adviserInformed": return record.adviserInformed || "";
          case "guardianInformed":
            return record.guardianInformed === "Yes"
              ? record.guardianName || "Yes"
              : record.guardianInformed || "";
          case "finalEvaluation": return record.finalEvaluation || "";
          case "timeOut": return record.timeOut || "";
          case "nod": return record.nod || "";
        }
      };

      return (Object.entries(columnFilters) as [VisitationFilterKey, string][]).every(([key, value]) => {
        if (!value) return true;

        const current = valueFor(key);

        if (key === "visitDate") {
          const [from, to] = value.split("|");
          return (!from || current >= from) && (!to || current <= to);
        }

        if (
          key === "adviserInformed" ||
          key === "guardianInformed" ||
          key === "medicineGiven"
        ) {
          return current.toLowerCase() === value.toLowerCase();
        }

        if (key === "courseYearBlock") {
          const normalizedCurrent = current.trim();

          if (!normalizedCurrent) return false;

          if (value === OTHER_COURSE_YEAR_BLOCK_FILTER) {
            return !KNOWN_COURSE_YEAR_BLOCK_CATEGORIES.some(
              (category) =>
                matchesCourseYearBlockCategory(
                  normalizedCurrent,
                  category
                )
            );
          }

          if (value === "Staff" || value === "Faculty") {
            return normalizedCurrent
              .toLowerCase()
              .includes(value.toLowerCase());
          }

          return matchesCourseYearBlockCategory(
            normalizedCurrent,
            value
          );
        }

        if (key === "quantity") {
          return current.toLowerCase().includes(value.toLowerCase());
        }

        return current.toLowerCase().includes(value.toLowerCase());
      });
    });

    if (!sortConfig) return filtered;

    const direction = sortConfig.direction === "asc" ? 1 : -1;
    const key = sortConfig.key;

    const getValue = (record: VisitationRecord): string => {
      switch (key) {
        case "visitDate": return record.visitDate?.slice(0, 10) || "";
        case "timeIn": return record.timeIn || "";
        case "fullName": return getPatientName(record.patient) || record.visitorName || "";
        case "courseYearBlock": return record.courseYearBlock || "";
        case "complaint": return record.complaint || "";
        case "medicineGiven": return record.medicineGiven || "";
        case "quantity": return record.quantity || "";
        case "adviserInformed": return record.adviserName || record.adviserInformed || "";
        case "guardianInformed":
          return record.guardianInformed === "Yes"
            ? record.guardianName || "Yes"
            : record.guardianInformed || "";
        case "finalEvaluation": return record.finalEvaluation || "";
        case "timeOut": return record.timeOut || "";
        case "nod": return record.nod || "";
      }
    };

    return [...filtered].sort((a, b) => {
      if (key === "quantity") {
        const aNumber = Number.parseFloat(getValue(a));
        const bNumber = Number.parseFloat(getValue(b));

        if (Number.isFinite(aNumber) && Number.isFinite(bNumber)) {
          return (aNumber - bNumber) * direction;
        }
      }

      return getValue(a).localeCompare(
        getValue(b),
        undefined,
        { numeric: true, sensitivity: "base" }
      ) * direction;
    });
  }, [records, searchTerm, columnFilters, sortConfig]);

  const exportHeaders = [
    "Date",
    "Time",
    "Fullname",
    "Course / Yr / Bloc / Staff / Faculty",
    "Complaint",
    "Signature",
    "Medicine Given",
    "Qty",
    "Adviser Informed",
    "Guardian Informed",
    "Final Evaluation",
    "Time Out",
    "N.O.D.",
  ];

  function getExportRows() {
    return filteredRecords.map((record) => [
      record.visitDate?.slice(0, 10) || "",
      record.timeIn || "",
      redactName(
        getPatientName(record.patient) ||
          record.visitorName ||
          "Unknown visitor"
      ),
      record.courseYearBlock || "",
      record.complaint || "",
      record.signature?.trim() || "",
      record.medicineGiven || "",
      record.quantity || "",
      record.adviserInformed === "Yes"
        ? record.adviserName?.trim() || "Yes"
        : record.adviserInformed || "",
      record.guardianInformed === "Yes"
        ? record.guardianName?.trim() || "Yes"
        : record.guardianInformed || "",
      record.finalEvaluation || "",
      record.timeOut || "",
      record.nod || "",
    ]);
  }

  function getExportFilename(extension: "xlsx" | "pdf") {
    const date = new Date().toISOString().slice(0, 10);
    return `visitation-records-${date}.${extension}`;
  }

  function handleExportExcel() {
    if (filteredRecords.length === 0) {
      setError("There are no visitation records to export.");
      return;
    }

    setError("");

    try {
      const worksheet = XLSX.utils.aoa_to_sheet([
        exportHeaders,
        ...getExportRows(),
      ]);

      worksheet["!cols"] = [
        { wch: 14 },
        { wch: 12 },
        { wch: 25 },
        { wch: 30 },
        { wch: 30 },
        { wch: 20 },
        { wch: 22 },
        { wch: 8 },
        { wch: 22 },
        { wch: 22 },
        { wch: 30 },
        { wch: 12 },
        { wch: 18 },
      ];

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Visitation Records"
      );

      XLSX.writeFile(
        workbook,
        getExportFilename("xlsx")
      );
    } catch (err) {
      console.error("Excel export error:", err);
      setError("Failed to export visitation records to Excel.");
    }
  }

  function handleExportPDF() {
    if (filteredRecords.length === 0) {
      setError("There are no visitation records to export.");
      return;
    }

    setError("");

    try {
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a3",
      });

      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text("Visitation Records", 10, 13);

      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text(
        `Total records: ${filteredRecords.length}`,
        10,
        18
      );

      autoTable(doc, {
        head: [exportHeaders],
        body: getExportRows(),
        startY: 23,
        theme: "grid",
        styles: {
          font: "helvetica",
          fontSize: 7,
          cellPadding: 1.5,
          overflow: "linebreak",
          valign: "middle",
        },
        headStyles: {
          fontStyle: "bold",
          halign: "center",
        },
        margin: {
          left: 8,
          right: 8,
        },
        horizontalPageBreak: true,
        horizontalPageBreakRepeat: [0, 1, 2],
      });

      doc.save(getExportFilename("pdf"));
    } catch (err) {
      console.error("PDF export error:", err);
      setError("Failed to export visitation records to PDF.");
    }
  }

  const hasActiveFilters = Object.values(columnFilters).some(Boolean);
  const hasActiveSearch = Boolean(searchTerm.trim());
  const hasActiveCriteria = hasActiveSearch || hasActiveFilters;

  function toggleSort(key: VisitationFilterKey) {
    setSortConfig((previous) => previous?.key === key
      ? { key, direction: previous.direction === "asc" ? "desc" : "asc" }
      : { key, direction: "asc" });
  }

  function clearAllFilters() {
    setSearchTerm("");
    setColumnFilters({});
    setActiveFilter(null);
  }

  function openColumnFilter(
    key: VisitationFilterKey,
    event: { currentTarget: HTMLButtonElement }
  ) {
    if (activeFilter === key) {
      setActiveFilter(null);
      setFilterPosition(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();

    const dropdownWidth = 256;
    const left = Math.max(
      8,
      Math.min(
        rect.left + rect.width / 2 - dropdownWidth / 2,
        window.innerWidth - dropdownWidth - 8
      )
    );

    setFilterPosition({
      top: rect.bottom + 8,
      left,
    });

    setActiveFilter(key);
  }

  function updateColumnFilter(
    key: VisitationFilterKey,
    value: string
  ) {
    setColumnFilters((previous) => {
      const next = { ...previous };
      const normalizedValue = value.trim();

      const isEmptyDateRange =
        key === "visitDate" &&
        !normalizedValue.replace("|", "").trim();

      if (normalizedValue && !isEmptyDateRange) {
        next[key] = normalizedValue;
      } else {
        delete next[key];
      }

      return next;
    });
  }

  function renderSortableHeader(
    label: string,
    key: VisitationFilterKey,
    filterType?: "text" | "date" | "select",
    options: string[] = []
  ) {
    const isOpen = activeFilter === key;
    const isFiltered = Boolean(columnFilters[key]);

    const isSortable = filterType === undefined;
    const isSorted = isSortable && sortConfig?.key === key;

    const dateParts = (columnFilters.visitDate || "|").split("|");

    return (
      <>
        <th className={`relative h-16 overflow-hidden border px-2 py-2 text-xs ${tableBorder}`}>
          <div className="flex min-w-0 items-center justify-center gap-1">
            <span className="min-w-0 whitespace-normal break-words">
              {label}
            </span>

            {isSortable && (
              <button
                type="button"
                onClick={() => toggleSort(key)}
                title={`Sort ${label}`}
                aria-label={`Sort ${label}`}
                className={`shrink-0 rounded p-1 hover:bg-blue-100 dark:hover:bg-gray-700 ${
                  isSorted
                    ? "text-[#1E4FD8] dark:text-blue-400"
                    : "text-[#64748B]"
                }`}
              >
                {isSorted ? (
                  sortConfig?.direction === "asc"
                    ? <ArrowUp size={13} />
                    : <ArrowDown size={13} />
                ) : (
                  <ArrowUpDown size={13} />
                )}
              </button>
            )}

            {filterType && (
              <button
                type="button"
                onClick={(event) => openColumnFilter(key, event)}
                title={`Filter ${label}`}
                aria-label={`Filter ${label}`}
                className={`shrink-0 rounded p-1 hover:bg-blue-100 dark:hover:bg-gray-700 ${
                  isFiltered || isOpen
                    ? "text-[#1E4FD8] dark:text-blue-400"
                    : "text-[#64748B]"
                }`}
              >
                <Filter size={13} />
              </button>
            )}
          </div>
        </th>

        {isOpen &&
          filterType &&
          filterPosition &&
          typeof document !== "undefined" &&
          createPortal(
            <>
              <button
                type="button"
                aria-label="Close filter"
                className="fixed inset-0 z-[9998] cursor-default"
                onClick={() => {
                  setActiveFilter(null);
                  setFilterPosition(null);
                }}
              />

              <div
                style={{
                  position: "fixed",
                  top: filterPosition.top,
                  left: filterPosition.left,
                }}
                className="z-[9999] max-h-[calc(100vh-16px)] w-64 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white p-3 text-left normal-case shadow-xl dark:border-gray-700 dark:bg-gray-900"
                onClick={(event) => event.stopPropagation()}
              >
                {filterType === "text" && (
                  <input
                    autoFocus
                    type="text"
                    value={columnFilters[key] || ""}
                    onChange={(event) =>
                      updateColumnFilter(key, event.target.value)
                    }
                    placeholder={`Type ${label.toLowerCase()}...`}
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-normal normal-case text-[#0F172A] outline-none focus:border-[#1E4FD8] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  />
                )}

                {filterType === "select" && (
                  <select
                    autoFocus
                    value={columnFilters[key] || ""}
                    onChange={(event) => {
                      updateColumnFilter(key, event.target.value);
                      setActiveFilter(null);
                      setFilterPosition(null);
                    }}
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-normal text-[#0F172A] outline-none focus:border-[#1E4FD8] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  >
                    <option value="">All</option>

                    {options.map((option) => (
                      <option key={option} value={option}>
                        {option === OTHER_COURSE_YEAR_BLOCK_FILTER
                          ? "Others"
                          : option}
                      </option>
                    ))}
                  </select>
                )}

                {filterType === "date" && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#64748B]">
                      From
                      <input
                        type="date"
                        value={dateParts[0] || ""}
                        onChange={(event) =>
                          updateColumnFilter(
                            key,
                            `${event.target.value}|${dateParts[1] || ""}`
                          )
                        }
                        className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-2 py-2 text-sm font-normal dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                      />
                    </label>

                    <label className="block text-xs font-medium text-[#64748B]">
                      To
                      <input
                        type="date"
                        value={dateParts[1] || ""}
                        onChange={(event) =>
                          updateColumnFilter(
                            key,
                            `${dateParts[0] || ""}|${event.target.value}`
                          )
                        }
                        className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-2 py-2 text-sm font-normal dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                      />
                    </label>
                  </div>
                )}

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      updateColumnFilter(key, "");
                      setActiveFilter(null);
                      setFilterPosition(null);
                    }}
                    className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-gray-100 dark:hover:bg-gray-800"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </>,
            document.body
          )}
      </>
    );
  }

  const totalPages = Math.ceil(
    filteredRecords.length / RECORDS_PER_PAGE
  );

  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * RECORDS_PER_PAGE;
    const endIndex = startIndex + RECORDS_PER_PAGE;

    return filteredRecords.slice(startIndex, endIndex);
  }, [filteredRecords, currentPage]);

  const firstRecord =
    filteredRecords.length === 0
      ? 0
      : (currentPage - 1) * RECORDS_PER_PAGE + 1;

  const lastRecord = Math.min(
    currentPage * RECORDS_PER_PAGE,
    filteredRecords.length
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, columnFilters, sortConfig]);

  useEffect(() => {
    if (totalPages === 0) {
      setCurrentPage(1);
    } else if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  function handleChange(
    field: keyof VisitationForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function handlePatientChange(patientId: string) {
    const selectedPatient = patients.find(
      (patient) => patient.id === Number(patientId)
    );

    setForm((previous) => ({
      ...previous,
      patientId,
      course: selectedPatient
        ? [selectedPatient.grade, selectedPatient.section]
            .filter(Boolean)
            .join(" - ")
        : "",
    }));
  }

  async function handleSubmit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    const hasPatient = Boolean(form.patientId.trim());
    const visitorName = form.visitorName?.trim() || "";

    if (!hasPatient && !visitorName) {
      setError(
        "Please select a registered patient or enter the visitor's name."
      );
      return;
    }

    if (hasPatient && visitorName) {
      setError(
        "Please choose either a registered patient or an unregistered visitor, not both."
      );
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      const response = await fetch("/api/visitation-logs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          patientId: hasPatient ? Number(form.patientId) : null,
          visitorName: hasPatient ? null : visitorName,
          visitDate: form.date,
          timeIn: form.time,
          courseYearBlock: form.course,
          complaint: form.complaint,
          signature: form.signature,
          medicineGiven: form.medicineGiven,
          quantity: form.qty,
          adviserInformed: form.adviserInformed,
          adviserName:
            form.adviserInformed === "Yes"
              ? form.adviserName.trim()
              : null,
          guardianInformed: form.guardianInformed,
          guardianName:
            form.guardianInformed === "Yes"
              ? form.guardianName.trim()
              : null,
          finalEvaluation: form.finalEvaluation,
          timeOut: form.timeOut,
          nod: form.nod,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to save visitation record."
        );
      }

      setForm(emptyForm);
      setVisitorType("registered");
      setIsModalOpen(false);

      await loadData();

      setSaveSuccess("Visitation record saved successfully.");
    } catch (err) {
      console.error("Save visitation record error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to save visitation record."
      );
    } finally {
      setIsSaving(false);
    }
  }

  function openModal() {
    setError("");
    setVisitorType("registered");

    setForm({
      ...emptyForm,
      patientId: patientIdFromUrl || "",
    });

    setIsModalOpen(true);
  }

  function closeModal() {
    setIsModalOpen(false);
    setForm(emptyForm);
    setVisitorType("registered");
    setError("");
  }

  function openOcrModal() {
    setOcrFile(null);
    setOcrRecord(null);
    setOcrEntries([]);
    setSelectedOcrEntries([]);
    setOcrError("");
    setOcrSuccess("");
    setShowOcrModal(true);
  }

  function closeOcrModal() {
    if (isOcrProcessing || isOcrSaving) return;

    setShowOcrModal(false);
    setOcrFile(null);
    setOcrRecord(null);
    setOcrEntries([]);
    setSelectedOcrEntries([]);
    setOcrError("");
    setOcrSuccess("");
  }

  async function handleOcrScan() {
    if (!ocrFile) {
      setOcrError("Please select an image first.");
      return;
    }

    setIsOcrProcessing(true);
    setOcrError("");
    setOcrSuccess("");
    setOcrRecord(null);
    setOcrEntries([]);
    setSelectedOcrEntries([]);

    try {
      const formData = new FormData();
      formData.append("file", ocrFile);

      const response = await fetch("/api/ocr/paddle", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || data.error || "OCR processing failed."
        );
      }

      if (!data.is_visitation_log || !data.visitation_record) {
        throw new Error(
          "The uploaded image was not detected as a Visitation Log. Please upload a clear image of the correct form."
        );
      }

      const record = data.visitation_record as OcrVisitationRecord;

      if (!Array.isArray(record.entries) || record.entries.length === 0) {
        throw new Error(
          "No visitation entries were detected. Try uploading a clearer image."
        );
      }

      const normalizedEntries: OcrVisitationReviewEntry[] =
        record.entries.map((entry) => {
          const medicineText = (entry.medicine_given || "")
            .trim()
            .toLowerCase();

          const noMedicine =
            !medicineText ||
            ["none", "no medicine", "n/a", "na", "nil"].includes(
              medicineText
            );

          const medicineMatch = noMedicine
            ? ""
            : findMedicineMatch(entry.medicine_given || "");

          return {
            ...entry,
            date: convertOcrDateToISO(entry.date || ""),
            time: convertOcrTime(entry.time || ""),
            time_out: convertOcrTime(entry.time_out || ""),
            medicine_given: medicineMatch,
            quantity: noMedicine ? "" : entry.quantity || "",
            adviser_informed: normalizeYesNo(
              entry.adviser_informed || ""
            ),
            guardian_informed: normalizeYesNo(
              entry.guardian_informed || ""
            ),
            patientId: "",
            visitorName: entry.full_name || "",
            visitorType: "unregistered",
          };
        });

      setOcrRecord(record);
      setOcrEntries(normalizedEntries);
      setSelectedOcrEntries(
        normalizedEntries.map((_, index) => index)
      );
      setOcrSuccess(
        `Successfully detected ${normalizedEntries.length} visitation record(s). Review the fields before saving.`
      );
    } catch (err) {
      console.error("Visitation OCR error:", err);

      setOcrError(
        err instanceof Error
          ? err.message
          : "Failed to process the visitation log image."
      );
    } finally {
      setIsOcrProcessing(false);
    }
  }

  function updateOcrEntry(
    index: number,
    field: keyof OcrVisitationReviewEntry,
    value: string
  ) {
    setOcrEntries((previous) =>
      previous.map((entry, entryIndex) =>
        entryIndex === index
          ? {
              ...entry,
              [field]: value,
              ...(field === "visitorType"
                ? {
                    patientId: "",
                    visitorName:
                      value === "unregistered"
                        ? entry.visitorName || entry.full_name
                        : "",
                  }
                : {}),
              ...(field === "patientId" && value
                ? {
                    visitorName: "",
                  }
                : {}),
              ...(field === "visitorName" && value
                ? {
                    patientId: "",
                  }
                : {}),
            }
          : entry
      )
    );
  }

  function toggleOcrEntry(index: number) {
    setSelectedOcrEntries((previous) =>
      previous.includes(index)
        ? previous.filter((item) => item !== index)
        : [...previous, index]
    );
  }

  function toggleAllOcrEntries() {
    if (selectedOcrEntries.length === ocrEntries.length) {
      setSelectedOcrEntries([]);
    } else {
      setSelectedOcrEntries(
        ocrEntries.map((_, index) => index)
      );
    }
  }

  function removeOcrEntry(index: number) {
    setOcrEntries((previous) =>
      previous.filter((_, entryIndex) => entryIndex !== index)
    );

    setSelectedOcrEntries((previous) =>
      previous
        .filter((item) => item !== index)
        .map((item) => (item > index ? item - 1 : item))
    );
  }

  function getOcrFieldConfidence(
    entryIndex: number,
    field: keyof OcrVisitationEntry
  ) {
    return ocrRecord?.field_confidence?.[entryIndex]?.[field];
  }

  function validateOcrEntry(
    entry: OcrVisitationReviewEntry
  ): string | null {
    if (!entry.date) return "Date is missing or invalid.";
    if (!entry.time) return "Time In is missing or invalid.";

    if (entry.visitorType === "registered" && !entry.patientId) {
      return "Select a registered patient.";
    }

    if (entry.visitorType === "unregistered" && !entry.visitorName.trim()) {
      return "Enter the visitor's name.";
    }

    if (entry.medicine_given && !MEDICINE_DICTIONARY.includes(entry.medicine_given)) {
      return "Select a valid medicine.";
    }

    if (entry.medicine_given && !entry.quantity.trim()) {
      return "Enter the medicine quantity.";
    }

    if (!entry.medicine_given && entry.quantity.trim()) {
      return "Select a medicine or clear the quantity.";
    }

    if (
      entry.quantity.trim() &&
      (!/^\d+$/.test(entry.quantity.trim()) ||
        Number(entry.quantity) < 1 ||
        !Number.isSafeInteger(Number(entry.quantity)))
    ) {
      return "Quantity must be a positive whole number.";
    }

    return null;
  }

  async function handleSaveOcrEntries() {
    if (selectedOcrEntries.length === 0) {
      setOcrError("Please select at least one entry to save.");
      return;
    }

    const entriesToSave = selectedOcrEntries.map(
      (index) => ({
        index,
        entry: ocrEntries[index],
      })
    );

    for (const item of entriesToSave) {
      const validationError = validateOcrEntry(item.entry);

      if (validationError) {
        setOcrError(
          `Entry ${item.index + 1}: ${validationError}`
        );
        return;
      }
    }

    setIsOcrSaving(true);
    setOcrError("");
    setOcrSuccess("");

    let savedCount = 0;
    const failedEntries: string[] = [];

    try {
      for (const item of entriesToSave) {
        const entry = item.entry;
        const hasPatient = entry.visitorType === "registered";

        try {
          const response = await fetch("/api/visitation-logs", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              patientId: hasPatient
                ? Number(entry.patientId)
                : null,
              visitorName: hasPatient
                ? null
                : entry.visitorName.trim(),
              visitDate: entry.date,
              timeIn: entry.time,
              courseYearBlock:
                entry.course_year_block_staff_faculty,
              complaint: entry.complaint,
              signature: "",
              medicineGiven: entry.medicine_given,
              quantity: entry.quantity,
              adviserInformed: entry.adviser_informed || "No",
              guardianInformed: entry.guardian_informed || "No",
              finalEvaluation: entry.final_evaluation,
              timeOut: entry.time_out,
              nod: entry.nod,
            }),
          });

          const data = await response.json();

          if (!response.ok) {
            throw new Error(
              data.message || "Failed to save this record."
            );
          }

          savedCount++;
        } catch (err) {
          failedEntries.push(
            `Entry ${item.index + 1}: ${
              err instanceof Error
                ? err.message
                : "Unknown error"
            }`
          );
        }
      }

      await loadData();

      if (failedEntries.length === 0) {
        setOcrSuccess(
          `Successfully saved all ${savedCount} visitation record(s).`
        );
        setOcrEntries([]);
        setSelectedOcrEntries([]);
        setOcrRecord(null);
        setOcrFile(null);
      } else {
        setOcrSuccess(
          `${savedCount} record(s) saved successfully. ${failedEntries.length} record(s) could not be saved.`
        );
        setOcrError(failedEntries.join("\n"));
      }
    } finally {
      setIsOcrSaving(false);
    }
  }

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  return (
    <div className="min-h-screen bg-[#F7F9FC] dark:bg-gray-950">
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      <main className="min-h-screen min-w-0 p-5 transition-[margin] duration-300 sm:p-8 lg:ml-[76px]">
        <div className="mx-auto max-w-7xl">
          {/* Page Header */}
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Open sidebar"
                className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E1E7EF] bg-white text-[#475569] shadow-sm transition hover:bg-[#F7F9FC] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 lg:hidden"
              >
                <Menu size={20} />
              </button>

              <div>
                <h1 className="text-2xl font-bold text-[#0F2F8F]">
                  Visitation Log
                </h1>
                <p className="mt-1 text-sm text-[#475569] dark:text-gray-400">
                  Log clinic visits through logbook scanning or manual entry.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-64 lg:w-72">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search visitation records..."
                  aria-label="Search visitation records"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-2 focus:ring-blue-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:focus:ring-blue-900"
                />
              </div>

              {/* Export dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsExportMenuOpen((previous) => !previous)}
                  disabled={filteredRecords.length === 0}
                  aria-expanded={isExportMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#475569] shadow-sm transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 sm:w-auto"
                >
                  Export
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${
                      isExportMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isExportMenuOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close export menu"
                      className="fixed inset-0 z-30 cursor-default"
                      onClick={() => setIsExportMenuOpen(false)}
                    />

                    <div
                      role="menu"
                      className="absolute right-0 z-40 mt-2 w-full min-w-[180px] overflow-hidden rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900 sm:w-48"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          handleExportExcel();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#475569] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                      >
                        <FileSpreadsheet
                          size={16}
                          className="text-green-600"
                        />
                        Excel (.xlsx)
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          handleExportPDF();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#475569] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                      >
                        <FileDown
                          size={16}
                          className="text-red-600"
                        />
                        PDF (.pdf)
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Add dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsAddMenuOpen((previous) => !previous)}
                  aria-expanded={isAddMenuOpen}
                  aria-haspopup="menu"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1741B5] sm:w-auto"
                >
                  <Plus size={17} />
                  Add
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${isAddMenuOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {isAddMenuOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close add menu"
                      className="fixed inset-0 z-30 cursor-default"
                      onClick={() => setIsAddMenuOpen(false)}
                    />

                    <div
                      role="menu"
                      className="absolute right-0 z-40 mt-2 w-full min-w-[180px] overflow-hidden rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900 sm:w-48"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAddMenuOpen(false);
                          openModal();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#475569] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                      >
                        <Plus size={16} className="text-[#1E4FD8]" />
                        Manual
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAddMenuOpen(false);
                          openOcrModal();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#475569] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                      >
                        <ScanLine size={16} className="text-[#1E4FD8]" />
                        Scan logbook
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {error && !isModalOpen && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Records */}
          <section className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900">
            {/* Table summary */}
            <div className="flex items-center justify-between border-b border-[#CBD5E1] p-4 dark:border-gray-700">
              <h2 className="text-sm font-semibold text-[#0F2F8F] dark:text-gray-100">
                Visitation Records
              </h2>

              <div className="flex items-center gap-3">
                {(hasActiveCriteria || sortConfig) && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAllFilters();
                      setSortConfig(null);
                    }}
                    className="text-xs font-semibold text-[#1E4FD8] hover:underline dark:text-blue-400"
                  >
                    Clear filters / sort
                  </button>
                )}

                <p className="whitespace-nowrap text-xs font-medium text-[#64748B] dark:text-gray-400">
                  {filteredRecords.length} of {records.length} visits
                </p>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1600px] table-auto border-collapse text-left text-xs">

                <thead>
                  <tr className="h-12 bg-[#E8F0F9] text-center font-semibold text-xs text-[#0F2F8F] dark:bg-blue-950/40 dark:text-gray-200">
                    <th
                      colSpan={6}
                      className={`overflow-hidden border px-3 py-3 text-xs ${tableBorder}`}
                    >
                      TO BE ACCOMPLISHED BY THE PATIENT/CLIENT
                    </th>
                    <th
                      colSpan={7}
                      className={`overflow-hidden border px-3 py-3 text-xs ${tableBorder}`}
                    >
                      TO BE ACCOMPLISHED BY NURSE
                    </th>
                  </tr>

                  <tr className="bg-[#F7F9FC] text-center font-semibold uppercase tracking-wide text-xs text-[#475569] dark:bg-gray-800 dark:text-gray-300">
                    {renderSortableHeader("Date", "visitDate")}
                    {renderSortableHeader("Time", "timeIn")}
                    <th className={`h-16 border px-2 py-2 text-center text-xs ${tableBorder}`}>
                      Fullname
                    </th>

                    {renderSortableHeader(
                      "Course / Yr / Bloc / Staff / Faculty",
                      "courseYearBlock",
                      "select",
                      COURSE_YEAR_BLOCK_FILTER_OPTIONS
                    )}

                    {renderSortableHeader("Complaint", "complaint", "text")}

                    <th className={`h-16 overflow-hidden border px-2 py-2 text-xs ${tableBorder}`}>
                      Signature
                    </th>

                    {renderSortableHeader("Medicine Given", "medicineGiven", "select", medicineFilterOptions)}
                    {renderSortableHeader("Qty", "quantity")}
                    {renderSortableHeader("Adviser Informed", "adviserInformed", "select", ["Yes", "No", "N/A"])}
                    {renderSortableHeader("Guardian Informed", "guardianInformed", "select", ["Yes", "No", "N/A"])}
                    {renderSortableHeader("Final Evaluation", "finalEvaluation", "text")}
                    {renderSortableHeader("Time Out", "timeOut")}
                    {renderSortableHeader("N.O.D.", "nod", "text")}
                  </tr>
                </thead>

                <tbody>
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={13}
                        className="h-12 px-6 py-16 text-center text-xs text-[#64748B] dark:text-gray-400"
                      >
                        Loading visitation records...
                      </td>
                    </tr>
                  ) : filteredRecords.length > 0 ? (
                    paginatedRecords.map((record) => {
                      const patientName =
                        getPatientName(record.patient) ||
                        record.visitorName ||
                        "Unknown visitor";

                      const adviserValue =
                        record.adviserInformed === "Yes"
                          ? record.adviserName?.trim() || "Yes"
                          : record.adviserInformed;

                      const dateValue = record.visitDate?.slice(0, 10) || "";
                      const timeInValue = record.timeIn || "";
                      const courseValue = record.courseYearBlock || "";
                      const complaintValue = record.complaint || "";
                      const signatureValue = record.signature?.trim() || "";
                      const medicineValue = record.medicineGiven || "";
                      const quantityValue = record.quantity || "";
                      const guardianValue =
                        record.guardianInformed === "Yes"
                          ? record.guardianName?.trim() || "Yes"
                          : record.guardianInformed || "";
                      const evaluationValue = record.finalEvaluation || "";
                      const timeOutValue = record.timeOut || "";
                      const nodValue = record.nod || "";

                      return (
                        <tr
                          key={record.id}
                          className="h-12 text-xs text-[#475569] transition hover:bg-[#F7F9FC] dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={dateValue}>
                              {dateValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={timeInValue}>
                              {timeInValue}
                            </span>
                          </td>

                          <td className={`${tableCellClass} font-medium text-[#0F172A] dark:text-gray-100`}>
                            <span className={cellValueClass} title={patientName}>
                              {patientName}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={courseValue}>
                              {courseValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={complaintValue}>
                              {complaintValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            {signatureValue ? (
                              <span
                                className={cellValueClass}
                                title={signatureValue}
                              >
                                {signatureValue}
                              </span>
                            ) : (
                              <div className="mx-auto w-full max-w-[120px] border-b border-[#475569] dark:border-gray-400" />
                            )}
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={medicineValue}>
                              {medicineValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={quantityValue}>
                              {quantityValue}
                            </span>
                          </td>

                          <td className={`${tableCellClass} text-center`}>
                            <span
                              className={cellValueClass}
                              title={adviserValue}
                            >
                              {adviserValue}
                            </span>
                          </td>

                          <td className={`${tableCellClass} text-center`}>
                            <span
                              className={cellValueClass}
                              title={guardianValue}
                            >
                              {guardianValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span
                              className={cellValueClass}
                              title={evaluationValue}
                            >
                              {evaluationValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={timeOutValue}>
                              {timeOutValue}
                            </span>
                          </td>

                          <td className={tableCellClass}>
                            <span className={cellValueClass} title={nodValue}>
                              {nodValue}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={13} className="px-6 py-16 text-center text-xs">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#E8F0F9] text-[#1E4FD8] dark:bg-blue-950 dark:text-blue-400">
                          <ClipboardList size={26} />
                        </div>

                        <h3 className="mt-4 font-semibold text-[#0F2F8F] dark:text-gray-100">
                          {hasActiveCriteria
                            ? "No matching records found"
                            : "No visitation records yet"}
                        </h3>

                        <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                          {hasActiveCriteria
                            ? "Try changing your search or filters."
                            : "Add a visitation record to get started."}
                        </p>

                        {hasActiveCriteria && (
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            className="mt-3 text-sm font-semibold text-[#1E4FD8] hover:text-[#1741B5] dark:text-blue-400"
                          >
                            Clear search and filters
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            <div className="flex flex-col gap-3 border-t border-[#CBD5E1] px-4 py-3 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-[#64748B] dark:text-gray-400">
                <p>
                  Showing {firstRecord}–{lastRecord} of{" "}
                  {filteredRecords.length} visits
                </p>
                <p className="mt-1">
                  {RECORDS_PER_PAGE} records per page · Scroll sideways to see all 13 columns.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <span className="whitespace-nowrap text-xs font-medium text-[#64748B] dark:text-gray-400">
                  Page {totalPages === 0 ? 0 : currentPage} of {totalPages}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((previous) =>
                        Math.max(previous - 1, 1)
                      )
                    }
                    disabled={currentPage === 1 || totalPages === 0}
                    className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    Previous
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((previous) =>
                        Math.min(previous + 1, totalPages)
                      )
                    }
                    disabled={
                      currentPage >= totalPages || totalPages === 0
                    }
                    className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Add Visitation Record Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-[#E1E7EF] p-5 dark:border-gray-700">
              <div>
                <h2 className="text-lg font-bold text-[#0F2F8F] dark:text-gray-100">
                  Add Visitation Record
                </h2>
                <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                  Enter the patient and nurse visitation details.
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="rounded-lg p-2 text-[#64748B] transition hover:bg-[#F7F9FC] dark:text-gray-400 dark:hover:bg-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="overflow-y-auto p-5"
            >
              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="mb-6">
                <h3 className="mb-4 border-b border-[#E1E7EF] pb-2 text-sm font-semibold text-[#0F2F8F] dark:border-gray-700 dark:text-blue-400">
                  Patient / Client Information
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <FormField label="Patient Type" required>
                    <select
                      value={visitorType}
                      onChange={(e) => {
                        const type = e.target.value as
                          | "registered"
                          | "unregistered";

                        setVisitorType(type);
                        setForm((previous) => ({
                          ...previous,
                          patientId: "",
                          visitorName: "",
                          course: "",
                        }));
                      }}
                      className={fieldClass}
                    >
                      <option value="registered">Student</option>
                      <option value="unregistered">Others</option>
                    </select>
                  </FormField>

                  <FormField label="Name" required>
                    <input
                      type="text"
                      required
                      value={form.visitorName}
                      onChange={(e) =>
                        handleChange("visitorName", e.target.value)
                      }
                      placeholder="Enter full name"
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="Date" required>
                    <input
                      type="date"
                      required
                      value={form.date}
                      onChange={(e) =>
                        handleChange("date", e.target.value)
                      }
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="Time" required>
                    <input
                      type="time"
                      required
                      value={form.time}
                      onChange={(e) =>
                        handleChange("time", e.target.value)
                      }
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="Course / Yr / Bloc / Staff / Faculty">
                    <input
                      type="text"
                      value={form.course}
                      onChange={(e) =>
                        handleChange("course", e.target.value)
                      }
                      placeholder="e.g. BSIT - 2A"
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="Complaint">
                    <input
                      type="text"
                      value={form.complaint}
                      onChange={(e) =>
                        handleChange("complaint", e.target.value)
                      }
                      placeholder="Enter patient's complaint"
                      className={fieldClass}
                    />
                  </FormField>
                </div>
              </div>

              <div className="mb-6">
                <h3 className="mb-4 border-b border-[#E1E7EF] pb-2 text-sm font-semibold text-[#0F2F8F] dark:border-gray-700 dark:text-blue-400">
                  Nurse Information
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <FormField label="Medicine Given">
                    <select
                      value={form.medicineGiven}
                      onChange={(e) =>
                        handleChange("medicineGiven", e.target.value)
                      }
                      className={fieldClass}
                    >
                      <option value="">No medicine given</option>
                      {MEDICINE_DICTIONARY.map((medicine) => (
                        <option key={medicine} value={medicine}>
                          {medicine}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField
                    label="Quantity"
                    required={!!form.medicineGiven}
                  >
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required={!!form.medicineGiven}
                      value={form.qty}
                      onChange={(e) =>
                        handleChange("qty", e.target.value)
                      }
                      placeholder="Enter quantity"
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="Adviser Informed">
                    <select
                      value={form.adviserInformed}
                      onChange={(e) => {
                        const value = e.target.value;

                        setForm((previous) => ({
                          ...previous,
                          adviserInformed: value,
                          adviserName:
                            value === "Yes" ? previous.adviserName : "",
                        }));
                      }}
                      className={fieldClass}
                    >
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                      <option value="N/A">N/A</option>
                    </select>
                  </FormField>

                  {form.adviserInformed === "Yes" && (
                    <FormField label="Adviser's Name" required>
                      <input
                        type="text"
                        required
                        value={form.adviserName}
                        onChange={(e) =>
                          handleChange("adviserName", e.target.value)
                        }
                        placeholder="Enter adviser's full name"
                        className={fieldClass}
                      />
                    </FormField>
                  )}

                  <FormField label="Guardian Informed">
                    <select
                      value={form.guardianInformed}
                      onChange={(e) => {
                        const value = e.target.value;

                        setForm((previous) => ({
                          ...previous,
                          guardianInformed: value,
                          guardianName:
                            value === "Yes" ? previous.guardianName : "",
                        }));
                      }}
                      className={fieldClass}
                    >
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                      <option value="N/A">N/A</option>
                    </select>
                  </FormField>

                  {form.guardianInformed === "Yes" && (
                    <FormField label="Guardian's Name" required>
                      <input
                        type="text"
                        required
                        value={form.guardianName}
                        onChange={(e) =>
                          handleChange("guardianName", e.target.value)
                        }
                        placeholder="Enter guardian's full name"
                        className={fieldClass}
                      />
                    </FormField>
                  )}

                  <FormField label="Final Evaluation">
                    <input
                      type="text"
                      value={form.finalEvaluation}
                      onChange={(e) =>
                        handleChange("finalEvaluation", e.target.value)
                      }
                      placeholder="Enter final evaluation"
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="Time Out">
                    <input
                      type="time"
                      value={form.timeOut}
                      onChange={(e) =>
                        handleChange("timeOut", e.target.value)
                      }
                      className={fieldClass}
                    />
                  </FormField>

                  <FormField label="N.O.D.">
                    <input
                      type="text"
                      value={form.nod}
                      onChange={(e) =>
                        handleChange("nod", e.target.value)
                      }
                      placeholder="Nurse on duty"
                      className={fieldClass}
                    />
                  </FormField>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-[#E1E7EF] pt-4 dark:border-gray-700 sm:flex-row sm:justify-end">
                <button
                  type="submit"
                  disabled={
                    isSaving ||
                    (visitorType === "registered" &&
                      patients.length === 0)
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#1741B5] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSaving ? "Saving..." : "Save Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Visitation OCR Modal */}
      {showOcrModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 sm:p-6">
          <div className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-[#E1E7EF] p-5 dark:border-gray-700">
              <div>
                <div className="flex items-center gap-2">
                  <ScanLine className="text-[#1E4FD8] dark:text-blue-400" size={22} />
                  <h2 className="text-lg font-bold text-[#0F2F8F] dark:text-gray-100">
                    Scan Visitation Log
                  </h2>
                </div>
                <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                  Upload a visitation log image, review the detected entries, and save them.
                </p>
              </div>

              <button
                type="button"
                onClick={closeOcrModal}
                disabled={isOcrProcessing || isOcrSaving}
                aria-label="Close OCR modal"
                className="rounded-lg p-2 text-[#64748B] transition hover:bg-[#F7F9FC] disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              <section className="mb-5 rounded-xl border border-[#E1E7EF] bg-[#F7F9FC] p-4 dark:border-gray-700 dark:bg-gray-800/50">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label className="mb-2 block text-sm font-semibold text-[#0F2F8F] dark:text-gray-200">
                      Visitation Log Image
                    </label>

                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isOcrProcessing || isOcrSaving}
                      onChange={(e) => {
                        setOcrFile(e.target.files?.[0] || null);
                        setOcrError("");
                        setOcrSuccess("");
                        setOcrRecord(null);
                        setOcrEntries([]);
                        setSelectedOcrEntries([]);
                      }}
                      className="block w-full cursor-pointer rounded-lg border border-[#E1E7EF] bg-white text-sm text-[#475569] file:mr-4 file:border-0 file:bg-[#1E4FD8] file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-white hover:file:bg-[#1741B5] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                    />

                    <p className="mt-2 text-xs text-[#64748B] dark:text-gray-400">
                      Supported formats: JPG, PNG, and WEBP.
                    </p>

                    {ocrFile && (
                      <p className="mt-2 text-sm text-[#475569] dark:text-gray-300">
                        Selected: <strong>{ocrFile.name}</strong>
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleOcrScan}
                    disabled={!ocrFile || isOcrProcessing || isOcrSaving}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1741B5] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isOcrProcessing ? (
                      <>
                        <Loader2 size={17} className="animate-spin" />
                        Processing Image...
                      </>
                    ) : (
                      <>
                        <Upload size={17} />
                        Scan Image
                      </>
                    )}
                  </button>
                </div>
              </section>

              {ocrError && (
                <div className="mb-4 whitespace-pre-line rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                    <span>{ocrError}</span>
                  </div>
                </div>
              )}

              {ocrSuccess && (
                <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                    <span>{ocrSuccess}</span>
                  </div>
                </div>
              )}

              {ocrRecord && (
                <div className="space-y-5">
                  <section className="rounded-xl border border-[#E1E7EF] p-4 dark:border-gray-700">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h3 className="font-semibold text-[#0F2F8F] dark:text-gray-100">
                          OCR Detection Results
                        </h3>
                        <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                          {ocrEntries.length} detected row(s) ·{" "}
                          {ocrRecord.table_detection?.physical_columns_detected ?? 0} physical columns detected
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full bg-green-100 px-3 py-1.5 font-medium text-[#1F7A44] dark:bg-green-950/40 dark:text-green-300">
                          High confidence
                        </span>
                        <span className="rounded-full bg-yellow-100 px-3 py-1.5 font-medium text-[#8A6100] dark:bg-yellow-950/40 dark:text-yellow-300">
                          Moderate
                        </span>
                        <span className="rounded-full bg-red-100 px-3 py-1.5 font-medium text-[#B42318] dark:bg-red-950/40 dark:text-red-300">
                          Needs review
                        </span>
                      </div>
                    </div>
                  </section>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <label className="flex items-center gap-2 text-sm font-medium text-[#475569] dark:text-gray-300">
                      <input
                        type="checkbox"
                        checked={
                          ocrEntries.length > 0 &&
                          selectedOcrEntries.length === ocrEntries.length
                        }
                        onChange={toggleAllOcrEntries}
                        className="h-4 w-4 rounded border-gray-300 text-[#1E4FD8] focus:ring-[#1E4FD8]"
                      />
                      Select all entries ({selectedOcrEntries.length} selected)
                    </label>

                    <p className="text-xs text-[#64748B] dark:text-gray-400">
                      Review each field. Red and gray fields need particular attention.
                    </p>
                  </div>

                  {ocrEntries.length > 0 ? (
                    <div className="space-y-5">
                      {ocrEntries.map((entry, index) => (
                        <section
                          key={index}
                          className="rounded-xl border border-[#E1E7EF] p-4 dark:border-gray-700"
                        >
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1F6] pb-3 dark:border-gray-800">
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={selectedOcrEntries.includes(index)}
                                onChange={() => toggleOcrEntry(index)}
                                aria-label={`Select entry ${index + 1}`}
                                className="h-4 w-4 rounded border-gray-300 text-[#1E4FD8] focus:ring-[#1E4FD8]"
                              />
                              <div>
                                <h4 className="font-semibold text-[#0F2F8F] dark:text-gray-100">
                                  Entry {index + 1}
                                </h4>
                                <p className="text-xs text-[#64748B] dark:text-gray-400">
                                  {entry.full_name || "Name not detected"}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeOcrEntry(index)}
                              disabled={isOcrSaving}
                              className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/30"
                            >
                              <Trash2 size={14} />
                              Remove row
                            </button>
                          </div>

                          <div className="mb-5 grid grid-cols-1 gap-4 rounded-lg bg-[#E8F0F9] p-3 dark:bg-blue-950/20 sm:grid-cols-2">
                            <FormField label="Visitor Type" required>
                              <select
                                value={entry.visitorType}
                                disabled={isOcrSaving}
                                onChange={(e) =>
                                  updateOcrEntry(
                                    index,
                                    "visitorType",
                                    e.target.value
                                  )
                                }
                                className={fieldClass}
                              >
                                <option value="unregistered">
                                  Unregistered Visitor
                                </option>
                                <option value="registered">
                                  Registered Patient
                                </option>
                              </select>
                            </FormField>

                            {entry.visitorType === "registered" ? (
                              <FormField label="Select Patient" required>
                                <select
                                  value={entry.patientId}
                                  disabled={isOcrSaving}
                                  onChange={(e) =>
                                    updateOcrEntry(
                                      index,
                                      "patientId",
                                      e.target.value
                                    )
                                  }
                                  className={fieldClass}
                                >
                                  <option value="">
                                    Select the correct patient
                                  </option>
                                  {patients.map((patient) => (
                                    <option
                                      key={patient.id}
                                      value={patient.id}
                                    >
                                      {getPatientName(patient)} ({patient.studentId})
                                    </option>
                                  ))}
                                </select>
                              </FormField>
                            ) : (
                              <FormField label="Visitor Name" required>
                                <input
                                  type="text"
                                  value={entry.visitorName}
                                  disabled={isOcrSaving}
                                  onChange={(e) =>
                                    updateOcrEntry(
                                      index,
                                      "visitorName",
                                      e.target.value
                                    )
                                  }
                                  className={fieldClass}
                                  placeholder="Enter visitor's name"
                                />
                              </FormField>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {ocrFields.map((field) => {
                              const confidence = getOcrFieldConfidence(
                                index,
                                field.key
                              );

                              const isMedicine =
                                field.key === "medicine_given";
                              const isAdviser =
                                field.key === "adviser_informed";
                              const isGuardian =
                                field.key === "guardian_informed";
                              const isDate = field.key === "date";
                              const isTime =
                                field.key === "time" ||
                                field.key === "time_out";
                              const isQuantity =
                                field.key === "quantity";
                              const isLongText =
                                field.key === "complaint" ||
                                field.key === "final_evaluation";

                              return (
                                <div
                                  key={field.key}
                                  className={
                                    isLongText
                                      ? "sm:col-span-2"
                                      : ""
                                  }
                                >
                                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                    <label className="text-sm font-medium text-[#475569] dark:text-gray-300">
                                      {field.label}
                                    </label>

                                    {confidence && (
                                      <span
                                        className={`rounded-full px-2 py-1 text-[10px] font-semibold ${getConfidenceClass(confidence.status)}`}
                                        title={getConfidenceLabel(confidence)}
                                      >
                                        {getConfidenceLabel(confidence)}
                                      </span>
                                    )}
                                  </div>

                                  {isMedicine ? (
                                    <select
                                      value={entry.medicine_given}
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      className={fieldClass}
                                    >
                                      <option value="">
                                        No medicine / Select medicine
                                      </option>
                                      {MEDICINE_DICTIONARY.map((medicine) => (
                                        <option
                                          key={medicine}
                                          value={medicine}
                                        >
                                          {medicine}
                                        </option>
                                      ))}
                                    </select>
                                  ) : isAdviser || isGuardian ? (
                                    <select
                                      value={
                                        isAdviser
                                          ? entry.adviser_informed
                                          : entry.guardian_informed
                                      }
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      className={fieldClass}
                                    >
                                      <option value="No">No</option>
                                      <option value="Yes">Yes</option>
                                      <option value="N/A">N/A</option>
                                    </select>
                                  ) : isDate ? (
                                    <input
                                      type="date"
                                      value={entry.date}
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      className={fieldClass}
                                    />
                                  ) : isTime ? (
                                    <input
                                      type="time"
                                      value={
                                        field.key === "time"
                                          ? entry.time
                                          : entry.time_out
                                      }
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      className={fieldClass}
                                    />
                                  ) : isQuantity ? (
                                    <input
                                      type="number"
                                      min="1"
                                      step="1"
                                      value={entry.quantity}
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      className={fieldClass}
                                      placeholder="Quantity"
                                    />
                                  ) : isLongText ? (
                                    <textarea
                                      value={entry[field.key]}
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      rows={2}
                                      className={fieldClass}
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      value={entry[field.key]}
                                      disabled={isOcrSaving}
                                      onChange={(e) =>
                                        updateOcrEntry(
                                          index,
                                          field.key,
                                          e.target.value
                                        )
                                      }
                                      className={fieldClass}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {entry.medicine_given &&
                            !MEDICINE_DICTIONARY.includes(
                              entry.medicine_given
                            ) && (
                              <p className="mt-3 text-xs text-red-600 dark:text-red-400">
                                Select a valid medicine from the dropdown.
                              </p>
                            )}
                        </section>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[#E1E7EF] px-5 py-12 text-center dark:border-gray-700">
                      <ClipboardList
                        size={28}
                        className="mx-auto text-gray-400"
                      />
                      <p className="mt-3 text-sm font-medium text-[#475569] dark:text-gray-300">
                        No entries to review.
                      </p>
                      <p className="mt-1 text-xs text-[#64748B] dark:text-gray-400">
                        Scan another image to detect visitation records.
                      </p>
                    </div>
                  )}

                  {ocrRecord.unmapped_ocr_text?.length > 0 && (
                    <section className="rounded-xl border border-yellow-200 bg-yellow-50 p-4 dark:border-yellow-900 dark:bg-yellow-950/20">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-yellow-800 dark:text-yellow-300">
                        <AlertTriangle size={16} />
                        Unmapped OCR Text
                      </h4>
                      <p className="mt-1 text-xs text-yellow-700 dark:text-yellow-400">
                        These text fragments could not be assigned to a field. Check them against the original image.
                      </p>
                      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-yellow-800 dark:text-yellow-300">
                        {ocrRecord.unmapped_ocr_text.map((text, index) => (
                          <li key={index}>{text}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <div className="sticky bottom-0 flex flex-col gap-3 border-t border-[#E1E7EF] bg-white py-4 dark:border-gray-700 dark:bg-gray-900 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-[#64748B] dark:text-gray-400">
                      Only selected and valid entries will be saved.
                    </p>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={closeOcrModal}
                        disabled={isOcrSaving}
                        className="rounded-lg border border-[#E1E7EF] px-5 py-2.5 text-sm font-medium text-[#475569] transition hover:bg-[#F7F9FC] disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                      >
                        Close
                      </button>

                      <button
                        type="button"
                        onClick={handleSaveOcrEntries}
                        disabled={
                          isOcrSaving ||
                          selectedOcrEntries.length === 0
                        }
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1741B5] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isOcrSaving ? (
                          <>
                            <Loader2
                              size={16}
                              className="animate-spin"
                            />
                            Saving Records...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={16} />
                            Save Selected ({selectedOcrEntries.length})
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Success Popup */}
      {saveSuccess && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-2xl dark:bg-gray-900">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircle2
                size={36}
                className="text-green-600 dark:text-green-400"
              />
            </div>

            <h2 className="text-xl font-bold text-gray-900 dark:text-white">
              Success!
            </h2>

            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
              {saveSuccess}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VisitationLogPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[#64748B]">
          Loading visitation log...
        </div>
      }
    >
      <VisitationLogContent />
    </Suspense>
  );
}

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-[#475569] dark:text-gray-300">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>
      {children}
    </label>
  );
}