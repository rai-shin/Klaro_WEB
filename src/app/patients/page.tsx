"use client";

import { FormEvent, useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Upload,
  Plus,
  Archive,
  X,
  Users,
  CheckCircle2,
} from "lucide-react";

import AppLayout from "@/components/AppLayout";

type Patient = {
  id: number;
  patientCode: string;
  studentId: string | null;
  patientType: string;
  otherPatientType: "VISITOR" | "STAFF" | "FACULTY" | null;
  firstName: string;
  middleName: string | null;
  lastName: string;
  dateOfBirth: string | null;
  age: number | null;
  sex: string | null;
  grade: string | null;
  section: string | null;
  program: string | null;
  contactNumber: string | null;
  address: string | null;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type FilterKey = "program" | "grade" | "section" | "gender";
type ColumnFilters = Record<FilterKey, string>;

type FilterPosition = {
  top: number;
  left: number;
};

type PatientForm = {
  patientType: "Student" | "Others";
  otherPatientType: "" | "VISITOR" | "STAFF" | "FACULTY";
  firstName: string;
  middleName: string;
  lastName: string;
  dateOfBirth: string;
  age: string;
  sex: string;
  grade: string;
  section: string;
  contactNumber: string;
  address: string;
  program: string;
};

type ImportFailure = {
  recordNumber: number;
  studentId: string;
  message: string;
};

type ImportResult = {
  imported: number;
  failed: number;
  failures: ImportFailure[];
};

const ITEMS_PER_PAGE = 5;
const IMPORT_PREVIEW_ITEMS_PER_PAGE = 10;

const PROGRAM_OPTIONS = [
  "BSIS",
  "BSE",
  "BSA",
  "BSAIS",
  "BSCRIM",
  "BSTM",
];

const YEAR_LEVEL_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
];

const SECTION_OPTIONS = [
  "Bloc 1",
  "Bloc 2",
  "Bloc 3",
  "Bloc 4",
];

const GENDER_OPTIONS = [
  "Male",
  "Female",
  "Prefer not to say",
];

const INITIAL_FILTERS: ColumnFilters = {
  program: "",
  grade: "",
  section: "",
  gender: "",
};

const INITIAL_PATIENT_FORM: PatientForm = {
  patientType: "Student",
  otherPatientType: "",
  firstName: "",
  middleName: "",
  lastName: "",
  dateOfBirth: "",
  age: "",
  sex: "",
  grade: "",
  section: "",
  contactNumber: "",
  address: "",
  program: "",
};

const FILTER_LABELS: Record<FilterKey, string> = {
  program: "Program",
  grade: "Year Level",
  section: "Section",
  gender: "Gender",
};

function calculateAge(dateOfBirth: string): string {
  if (!dateOfBirth) return "";

  const [year, month, day] = dateOfBirth.split("-").map(Number);
  if (!year || !month || !day) return "";

  const today = new Date();
  let age = today.getFullYear() - year;

  const birthdayNotReached =
    today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day);

  if (birthdayNotReached) age--;

  return age >= 0 ? String(age) : "";
}

// FORMAT YEAR LEVEL CONSISTENTLY
function formatYearLevel(value: string | null | undefined): string {
  const normalized = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  const yearLevelMap: Record<string, string> = {
    "1": "1st Year",
    "1st": "1st Year",
    "1st year": "1st Year",
    "first year": "1st Year",

    "2": "2nd Year",
    "2nd": "2nd Year",
    "2nd year": "2nd Year",
    "second year": "2nd Year",

    "3": "3rd Year",
    "3rd": "3rd Year",
    "3rd year": "3rd Year",
    "third year": "3rd Year",

    "4": "4th Year",
    "4th": "4th Year",
    "4th year": "4th Year",
    "fourth year": "4th Year",
  };

  if (!normalized) return "";

  return (
    yearLevelMap[normalized] ??
    normalized.replace(/(^|[\s'-])([a-z])/g, (_, separator, letter) =>
      `${separator}${letter.toUpperCase()}`
    )
  );
}

// REDACT NAMES FOR EXPORTED FILES AND IMPORT PREVIEW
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

// REDACT A NAME VALUE FROM THE IMPORT PREVIEW
function redactPreviewName(value: unknown): string {
  const name = String(value ?? "").trim();

  return name ? redactName(name) : "—";
}

export default function PatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [patientIdSort, setPatientIdSort] = useState<"asc" | "desc">("asc");
  const [isPatientIdSortActive, setIsPatientIdSortActive] = useState(false);

  // COLUMN FILTER STATES
  const [columnFilters, setColumnFilters] =
    useState<ColumnFilters>(INITIAL_FILTERS);
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);
  const [filterPosition, setFilterPosition] =
    useState<FilterPosition | null>(null);

  const filterPopupRef = useRef<HTMLDivElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  // IMPORT STATES
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<Record<string, unknown>[]>(
    []
  );
  const [importError, setImportError] = useState("");
  const [importPreviewPage, setImportPreviewPage] = useState(1);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isImportSuccessOpen, setIsImportSuccessOpen] = useState(false);

  // ADD PATIENT MODAL STATES
  const [isAddPatientOpen, setIsAddPatientOpen] = useState(false);
  const [isSavingPatient, setIsSavingPatient] = useState(false);
  const [addPatientMessage, setAddPatientMessage] = useState("");
  const [addPatientError, setAddPatientError] = useState("");
  const [patientForm, setPatientForm] =
    useState<PatientForm>(INITIAL_PATIENT_FORM);

  // ARCHIVE PATIENT MODAL STATES
  const [patientToArchive, setPatientToArchive] =
    useState<Patient | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const [isArchiveSuccessOpen, setIsArchiveSuccessOpen] =
    useState(false);

  // FETCH PATIENTS
  async function fetchPatients() {
    try {
      setLoading(true);
      setError("");

      const response = await fetch("/api/patients");

      if (!response.ok) {
        throw new Error("Failed to fetch patients.");
      }

      const data = await response.json();
      setPatients(data);
    } catch (error) {
      console.error(error);
      setError("Unable to load patient records.");
    } finally {
      setLoading(false);
    }
  }

  // OPEN ARCHIVE CONFIRMATION MODAL
  function handleArchive(patient: Patient) {
    setPatientToArchive(patient);
    setArchiveError("");
  }

  // CLOSE ARCHIVE CONFIRMATION MODAL
  function closeArchiveModal() {
    if (isArchiving) return;

    setPatientToArchive(null);
    setArchiveError("");
  }

  // CONFIRM ARCHIVE
  async function confirmArchive() {
    if (!patientToArchive || isArchiving) return;

    setIsArchiving(true);
    setArchiveError("");

    try {
      const response = await fetch(
        `/api/patients/${patientToArchive.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ isArchived: true }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to archive patient."
        );
      }

      setPatientToArchive(null);

      await fetchPatients();

      setIsArchiveSuccessOpen(true);
    } catch (error) {
      console.error("Archive patient error:", error);

      setArchiveError(
        error instanceof Error
          ? error.message
          : "Unable to archive patient."
      );
    } finally {
      setIsArchiving(false);
    }
  }

  // INITIAL FETCH
  useEffect(() => {
    queueMicrotask(() => {
      void fetchPatients();
    });
  }, []);

  // OPEN FILTER POPUP
  function handleOpenFilter(
    field: FilterKey,
    event: React.MouseEvent<HTMLButtonElement>
  ) {
    if (openFilter === field) {
      setOpenFilter(null);
      setFilterPosition(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const popupWidth = 240;
    const viewportPadding = 12;

    let left = rect.left;

    if (left + popupWidth > window.innerWidth - viewportPadding) {
      left = window.innerWidth - popupWidth - viewportPadding;
    }

    left = Math.max(viewportPadding, left);

    setFilterPosition({
      top: rect.bottom + 8,
      left,
    });

    setOpenFilter(field);
  }

  // CLOSE FILTER POPUP
  function closeFilterPopup() {
    setOpenFilter(null);
    setFilterPosition(null);
  }

  // CLOSE POPUP WHEN CLICKING OUTSIDE OR PRESSING ESCAPE
  useEffect(() => {
    if (!openFilter) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;

      if (filterPopupRef.current?.contains(target)) return;

      const filterButtons = document.querySelectorAll(
        "[data-filter-trigger]"
      );

      for (const button of Array.from(filterButtons)) {
        if (button.contains(target)) return;
      }

      closeFilterPopup();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeFilterPopup();
      }
    }

    function handleViewportChange() {
      closeFilterPopup();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [openFilter]);

  // FOCUS FILTER INPUT WHEN POPUP OPENS
  useEffect(() => {
    if (openFilter) {
      requestAnimationFrame(() => {
        filterInputRef.current?.focus();
      });
    }
  }, [openFilter]);

  // UPDATE COLUMN FILTER
  function handleColumnFilterChange(field: FilterKey, value: string) {
    setColumnFilters((previous) => ({
      ...previous,
      [field]: value,
    }));

    setCurrentPage(1);
  }

  // CLEAR ALL COLUMN FILTERS
  function clearAllFilters() {
    setColumnFilters(INITIAL_FILTERS);
    setSearch("");
    setCurrentPage(1);
    closeFilterPopup();
  }

  // FILTER PATIENTS
  const filteredPatients = patients.filter((patient) => {
    const searchValue = search.toLowerCase().trim();

    const fullName =
      `${patient.firstName} ${
        patient.middleName ?? ""
      } ${patient.lastName}`.toLowerCase();

    const matchesSearch =
      !searchValue ||
      fullName.includes(searchValue) ||
      (patient.patientCode ?? "").toLowerCase().includes(searchValue) ||
      (patient.studentId ?? "").toLowerCase().includes(searchValue) ||
      (patient.program ?? "").toLowerCase().includes(searchValue) ||
      (patient.grade ?? "").toLowerCase().includes(searchValue) ||
      (patient.section ?? "").toLowerCase().includes(searchValue);

    const matchesProgram =
      !columnFilters.program ||
      (patient.program ?? "").trim().toUpperCase() ===
        columnFilters.program.toUpperCase();

    const matchesGrade = (patient.grade ?? "")
      .toLowerCase()
      .includes(columnFilters.grade.toLowerCase().trim());

    const matchesSection = (patient.section ?? "")
      .toLowerCase()
      .includes(columnFilters.section.toLowerCase().trim());

    const matchesGender =
      !columnFilters.gender ||
      (patient.sex ?? "").trim().toLowerCase() ===
        columnFilters.gender.trim().toLowerCase();

    return (
      matchesSearch &&
      matchesProgram &&
      matchesGrade &&
      matchesSection &&
      matchesGender
    );
  });

  // PATIENT ID SORTING
  const sortedPatients = [...filteredPatients].sort((a, b) => {
    if (!isPatientIdSortActive) return 0;

    const comparison = (a.patientCode ?? "").localeCompare(
      b.patientCode ?? "",
      undefined,
      { numeric: true, sensitivity: "base" }
    );

    return patientIdSort === "asc" ? comparison : -comparison;
  });

  function handlePatientIdSort() {
    if (!isPatientIdSortActive) {
      setPatientIdSort("asc");
      setIsPatientIdSortActive(true);
    } else {
      setPatientIdSort((previous) => (previous === "asc" ? "desc" : "asc"));
    }
    setCurrentPage(1);
  }

  // PAGINATION
  const totalPages = Math.ceil(sortedPatients.length / ITEMS_PER_PAGE);
  const validPage = Math.min(currentPage, Math.max(totalPages, 1));
  const startIndex = (validPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedPatients = sortedPatients.slice(startIndex, endIndex);

  // LOG EXPORT ACTIVITY
  async function logExportActivity(format: "Excel" | "PDF") {
    try {
      const response = await fetch("/api/activity/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          format,
          resource: "Patient list",
        }),
      });

      if (!response.ok) {
        console.error("[Klaro Export] Failed to save export activity.");
      }
    } catch (error) {
      console.error("[Klaro Export] Activity logging error:", error);
    }
  }

  // EXPORT TO EXCEL
  async function exportToExcel() {
    try {
      const exportData = filteredPatients.map((patient) => ({
        "Patient ID": patient.patientCode,
        "Full Name": redactName(
          [
            patient.firstName,
            patient.middleName,
            patient.lastName,
          ]
            .filter(Boolean)
            .join(" ")
        ),
        Program: patient.program || "",
        "Year Level": formatYearLevel(patient.grade),
        Section: patient.section || "",
        Gender: patient.sex || "",
      }));

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(workbook, worksheet, "Patient List");
      XLSX.writeFile(workbook, "Clinova_Patient_List.xlsx");

      await logExportActivity("Excel");
    } catch (error) {
      console.error("[Klaro Export] Excel export failed:", error);
      alert("Unable to export the patient list to Excel.");
    }
  }

  // EXPORT TO PDF
  async function exportToPDF() {
    try {
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      doc.setFontSize(16);
      doc.text("Clinova - Patient List", 14, 15);

      doc.setFontSize(9);
      doc.text(`Total Patients: ${filteredPatients.length}`, 14, 22);

      const tableData = filteredPatients.map((patient) => [
        patient.patientCode,
        redactName(
          [
            patient.firstName,
            patient.middleName,
            patient.lastName,
          ]
            .filter(Boolean)
            .join(" ")
        ),
        patient.program || "—",
        formatYearLevel(patient.grade) || "—",
        patient.section || "—",
        patient.sex || "—",
      ]);

      autoTable(doc, {
        startY: 28,
        head: [[
          "Patient ID",
          "Full Name",
          "Program",
          "Year Level",
          "Section",
          "Gender",
        ]],
        body: tableData,
        theme: "grid",
        styles: {
          fontSize: 8,
          cellPadding: 3,
        },
        headStyles: {
          fillColor: [37, 99, 235],
        },
      });

      doc.save("Clinova_Patient_List.pdf");
      await logExportActivity("PDF");
    } catch (error) {
      console.error("[Klaro Export] PDF export failed:", error);
      alert("Unable to export the patient list to PDF.");
    }
  }

  // SEARCH HANDLER
  function handleSearchChange(value: string) {
    setSearch(value);
    setCurrentPage(1);
  }

  // PAGINATION HANDLERS
  function goToPreviousPage() {
    setCurrentPage((page) => Math.max(page - 1, 1));
  }

  function goToNextPage() {
    setCurrentPage((page) => Math.min(page + 1, totalPages));
  }

  // DISPLAY RANGE
  const showingStart =
    filteredPatients.length === 0 ? 0 : startIndex + 1;
  const showingEnd = Math.min(endIndex, filteredPatients.length);

  // IMPORT PREVIEW PAGINATION
  const importPreviewTotalPages = Math.ceil(
    importPreview.length / IMPORT_PREVIEW_ITEMS_PER_PAGE
  );

  const validImportPreviewPage = Math.min(
    importPreviewPage,
    Math.max(importPreviewTotalPages, 1)
  );

  const importPreviewStartIndex =
    (validImportPreviewPage - 1) * IMPORT_PREVIEW_ITEMS_PER_PAGE;

  const paginatedImportPreview = importPreview.slice(
    importPreviewStartIndex,
    importPreviewStartIndex + IMPORT_PREVIEW_ITEMS_PER_PAGE
  );

  function goToPreviousImportPreviewPage() {
    setImportPreviewPage((page) => Math.max(page - 1, 1));
  }

  function goToNextImportPreviewPage() {
    setImportPreviewPage((page) =>
      Math.min(page + 1, importPreviewTotalPages)
    );
  }


  // AUTOMATIC IMPORT PREVIEW WHEN AN EXCEL FILE IS SELECTED
  async function handlePreviewImport(file: File) {
    if (isImporting || isPreviewing) return;

    setIsPreviewing(true);

    try {
      setImportError("");
      setImportPreview([]);
      setImportPreviewPage(1);
      setImportResult(null);
      setImportProgress(0);

      const fileBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(fileBuffer, { type: "array" });

      // READ FIRST WORKSHEET ONLY
      const firstSheetName = workbook.SheetNames[0];

      if (!firstSheetName) {
        setImportError("The Excel file does not contain a worksheet.");
        return;
      }

      const worksheet = workbook.Sheets[firstSheetName];

      const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: "",
        blankrows: false,
      });

      if (rows.length === 0) {
        setImportError("The selected worksheet is empty.");
        return;
      }

      const clean = (value: unknown) => String(value ?? "").trim();

      const normalize = (value: unknown) =>
        clean(value).toUpperCase().replace(/\s+/g, " ");

      // FIND HEADER ROW USING ONLY SN AND STUDENT ID NUMBER
      const headerIndex = rows.findIndex((row) => {
        const cells = row.map(normalize);

        return (
          cells.includes("SN") &&
          cells.includes("STUDENT ID NUMBER")
        );
      });

      if (headerIndex === -1) {
        setImportError(
          'Could not find the required "SN" and "STUDENT ID NUMBER" columns in the worksheet.'
        );
        return;
      }

      // IDENTIFY COLUMN POSITIONS FROM THE DETECTED HEADER ROW
      const headerCells = rows[headerIndex].map(normalize);

      const getColumnIndex = (header: string) =>
        headerCells.indexOf(header);

      const columnIndexes = {
        sn: getColumnIndex("SN"),
        studentId: getColumnIndex("STUDENT ID NUMBER"),
        lastName: getColumnIndex("LAST NAME"),
        firstName: getColumnIndex("FIRST NAME"),
        middleName: getColumnIndex("MIDDLE NAME"),
        gender: getColumnIndex("GENDER"),
      };

      let currentProgram = "";
      let currentGrade = "";
      let currentSection = "";
      let skipSpecialSection = false;
      let headerFound = false;

      const activeStudents: Record<string, unknown>[] = [];

      for (let index = 0; index < rows.length; index++) {
        const row = rows[index].map(clean);

        const getCell = (columnIndex: number) =>
          columnIndex >= 0 ? row[columnIndex] ?? "" : "";

        const columnA = row[0] ?? "";
        const rowText = normalize(row.join(" "));

        if (!rowText) continue;

        if (index === headerIndex) {
          headerFound = true;
          continue;
        }

        // SKIP SPECIAL SECTIONS
        if (/TRANSFERRED|SHIFTED|NO SHOW|INACTIVE/.test(rowText)) {
          skipSpecialSection = true;
          continue;
        }

        // DETECT PROGRAM, YEAR LEVEL, AND BLOCK
        // Example: BSIS 4-1 = BSIS, 4th Year, Bloc 1
        // Example: BSIS 1-4 = BSIS, 1st Year, Bloc 4
        const sectionMatch = rowText.match(
          /\b(BS[A-Z]+|BSA|BSBA|BSTM|BSE|BSHM|BSIT|BSCS)\s+([1-4])\s*-\s*([1-4])\b/
        );

        if (sectionMatch) {
          const yearNumber = Number(sectionMatch[2]);
          const blockNumber = sectionMatch[3];

          currentProgram = sectionMatch[1];
          currentGrade = formatYearLevel(String(yearNumber));
          currentSection = `Bloc ${blockNumber}`;

          skipSpecialSection = false;
          continue;
        }

        if (!headerFound) continue;

        // SKIP NOTES AND HEADING ROWS
        if (
          /^NOTE:?/.test(normalize(columnA)) ||
          rowText.startsWith("LIST OF ENROLLEES") ||
          rowText.startsWith("FIRST SEMESTER") ||
          rowText.startsWith("CARD-MRI")
        ) {
          continue;
        }

        // READ VALUES USING THEIR DETECTED COLUMN POSITIONS
        const studentId = getCell(columnIndexes.studentId);
        const lastName = getCell(columnIndexes.lastName);
        const firstName = getCell(columnIndexes.firstName);
        const middleName = getCell(columnIndexes.middleName);
        const genderValue = getCell(columnIndexes.gender);

        // KEEP EXISTING STUDENT DATA VALIDATION
        const hasStudentData =
          studentId !== "" &&
          lastName !== "" &&
          firstName !== "";

        if (!hasStudentData || skipSpecialSection) continue;

        if (!currentProgram || !currentGrade || !currentSection) {
          continue;
        }

        // NORMALIZE GENDER
        const normalizedGender = normalize(genderValue);

        let gender = genderValue;

        if (["M", "MALE"].includes(normalizedGender)) {
          gender = "Male";
        } else if (["F", "FEMALE"].includes(normalizedGender)) {
          gender = "Female";
        } else if (
          ["PREFER NOT TO SAY", "PREFER NOT TO DISCLOSE"].includes(
            normalizedGender
          )
        ) {
          gender = "Prefer not to say";
        }

        activeStudents.push({
          studentId,
          lastName,
          firstName,
          middleName,
          sex: gender,
          program: currentProgram,
          grade: currentGrade,
          section: currentSection,
        });
      }

      if (activeStudents.length === 0) {
        setImportError(
          "No active student records were found. Please check the worksheet format."
        );
        return;
      }

      setImportPreview(activeStudents);
      setImportPreviewPage(1);

      console.log("Active students parsed:", activeStudents);
      console.log("Number of active students:", activeStudents.length);
    } catch (error) {
      console.error("Excel preview error:", error);

      setImportError(
        "Unable to read this Excel file. Please check the file."
      );
    } finally {
      setIsPreviewing(false);
    }
  }


  // IMPORT PREVIEWED STUDENTS INTO PATIENT RECORDS
  async function handleImportRecords() {
    if (
      importPreview.length === 0 ||
      isImporting ||
      isPreviewing
    ) {
      return;
    }

    setIsImporting(true);
    setImportProgress(0);
    setImportResult(null);
    setImportError("");

    let imported = 0;
    const failures: ImportFailure[] = [];

    try {
      for (let index = 0; index < importPreview.length; index++) {
        const student = importPreview[index];
        const studentId = String(student.studentId ?? "").trim();

        const payload = {
          patientType: "Student",
          studentId: studentId || null,
          firstName: String(student.firstName ?? "").trim(),
          middleName: String(student.middleName ?? "").trim(),
          lastName: String(student.lastName ?? "").trim(),
          sex: String(student.sex ?? "").trim() || null,
          program: String(student.program ?? "").trim() || null,
          grade: formatYearLevel(String(student.grade ?? "")) || null,
          section: String(student.section ?? "").trim() || null,
        };

        try {
          const response = await fetch("/api/patients", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });

          const data = await response.json().catch(() => ({}));

          if (!response.ok) {
            failures.push({
              recordNumber: index + 1,
              studentId: studentId || "No Student ID",
              message:
                data.message ||
                `Failed to create patient (HTTP ${response.status}).`,
            });
          } else {
            imported++;
          }
        } catch (error) {
          failures.push({
            recordNumber: index + 1,
            studentId: studentId || "No Student ID",
            message:
              error instanceof Error
                ? error.message
                : "Unable to connect to the server.",
          });
        }

        setImportProgress(index + 1);
      }

      const result: ImportResult = {
        imported,
        failed: failures.length,
        failures,
      };

      setImportResult(result);

      if (imported > 0) {
        setSearch("");
        setColumnFilters(INITIAL_FILTERS);
        setCurrentPage(1);
        setIsPatientIdSortActive(false);

        await fetchPatients();
      }

      // CLOSE IMPORT MODAL AFTER IMPORT COMPLETES
      setIsImportOpen(false);
      setImportFile(null);
      setImportPreview([]);
      setImportPreviewPage(1);
      setImportError("");
      setImportProgress(0);

      // OPEN THE SEPARATE IMPORT RESULT MODAL
      setIsImportSuccessOpen(true);
    } catch (error) {
      console.error("Patient import error:", error);

      setImportError(
        "An unexpected error occurred while importing patient records."
      );
    } finally {
      setIsImporting(false);
    }
  }

  // CLOSE IMPORT MODAL
  function closeImportModal() {
    if (isImporting || isPreviewing) return;

    setIsImportOpen(false);
    setImportFile(null);
    setImportPreview([]);
    setImportPreviewPage(1);
    setImportError("");
    setImportResult(null);
    setImportProgress(0);
  }

  // CLOSE IMPORT RESULT MODAL
  function closeImportResultModal() {
    setIsImportSuccessOpen(false);
    setImportResult(null);
  }

  // ADD PATIENT FORM INPUT CHANGE
  function handlePatientFormChange(
    event: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >
  ) {
    const { name, value } = event.target;

    if (name === "dateOfBirth") {
      setPatientForm((previous) => ({
        ...previous,
        dateOfBirth: value,
        age: calculateAge(value),
      }));
      return;
    }

    if (name === "patientType") {
      setPatientForm((previous) => ({
        ...previous,
        patientType: value as "Student" | "Others",
        otherPatientType: "",
        ...(value === "Others"
          ? { grade: "", section: "", program: "" }
          : {}),
      }));
      return;
    }

    if (name === "contactNumber") {
      setPatientForm((previous) => ({
        ...previous,
        contactNumber: value.replace(/\D/g, "").slice(0, 11),
      }));
      return;
    }

    setPatientForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  // OPEN ADD PATIENT MODAL
  function openAddPatientModal() {
    setAddPatientError("");
    setAddPatientMessage("");
    setIsAddPatientOpen(true);
  }

  // CLOSE ADD PATIENT MODAL
  function closeAddPatientModal() {
    if (isSavingPatient) return;

    setIsAddPatientOpen(false);
    setAddPatientMessage("");
    setAddPatientError("");
  }

  // SUBMIT ADD PATIENT FORM
  async function handleAddPatientSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setIsSavingPatient(true);
    setAddPatientMessage("");
    setAddPatientError("");

    try {
      const response = await fetch("/api/patients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patientForm),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to create patient.");
      }

      setAddPatientMessage("Patient successfully added.");

      await fetchPatients();

      setPatientForm({ ...INITIAL_PATIENT_FORM });
      setCurrentPage(1);
      setSearch("");
      setColumnFilters(INITIAL_FILTERS);

      window.setTimeout(() => {
        setIsAddPatientOpen(false);
        setAddPatientMessage("");
      }, 800);
    } catch (error) {
      setAddPatientError(
        error instanceof Error
          ? error.message
          : "Something went wrong."
      );
    } finally {
      setIsSavingPatient(false);
    }
  }

  // DISPLAY TEXT WITH EACH WORD'S FIRST LETTER CAPITALIZED
  function capitalizeWords(value: string | null | undefined) {
    return (value ?? "")
      .trim()
      .toLowerCase()
      .replace(/(^|[\s'-])([a-z])/g, (_, separator, letter) =>
        `${separator}${letter.toUpperCase()}`
      );
  }

  // PATIENT NAME
  function getPatientName(patient: Patient) {
    return [
      capitalizeWords(patient.lastName),
      `${capitalizeWords(patient.firstName)} ${capitalizeWords(patient.middleName)}`.trim(),
    ]
      .filter(Boolean)
      .join(", ");
  }

  // REUSABLE FILTERABLE TABLE HEADER
  function renderFilterHeader(field: FilterKey) {
    const isActive = columnFilters[field].trim() !== "";
    const isOpen = openFilter === field;

    return (
      <th
        key={field}
        className="min-w-[145px] whitespace-nowrap px-4 py-3 text-center sm:px-5"
      >
        <button
          type="button"
          data-filter-trigger
          onClick={(event) => handleOpenFilter(field, event)}
          aria-expanded={isOpen}
          aria-label={`Filter by ${FILTER_LABELS[field]}`}
          className={`inline-flex items-center justify-center gap-2 rounded-md text-sm font-bold uppercase tracking-[0.06em] transition hover:text-[#1E4FD8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E4FD8] ${
            isActive || isOpen ? "text-[#1E4FD8]" : "text-[#475569]"
          }`}
        >
          {FILTER_LABELS[field]}

          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
          />

          {isActive && (
            <span className="h-1.5 w-1.5 rounded-full bg-[#1E4FD8]" />
          )}
        </button>
      </th>
    );
  }

  const hasActiveFilters =
    search.trim() !== "" || Object.values(columnFilters).some(Boolean);

  return (
    <AppLayout>
      <div className="min-h-screen bg-[#F7F9FC] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* PAGE HEADER */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#0F2F8F] sm:text-[28px]">
                Patient List
              </h1>

              <p className="mt-1 text-sm text-[#4A607D] sm:text-[15px]">
                Search, register and manage school clinic patients.
              </p>
            </div>

            {/* TOOLBAR */}
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              {/* SEARCH */}
              <div className="relative w-full sm:w-[180px]">
                <label htmlFor="patient-search" className="sr-only">
                  Search patients
                </label>

                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4A607D]" />

                <input
                  id="patient-search"
                  type="search"
                  autoComplete="off"
                  placeholder="Search patients..."
                  value={search}
                  onChange={(event) => handleSearchChange(event.target.value)}
                  className="h-11 w-full rounded-lg border border-[#C5D5E8] bg-white pl-9 pr-3 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC]"
                />
              </div>

              {/* IMPORT */}
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#C5D5E8] bg-white px-5 text-sm font-semibold text-[#0F2F8F] transition hover:bg-[#F2F7FC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8] sm:w-auto"
              >
                <Upload className="h-4 w-4" />
                Import
              </button>

              {/* EXPORT */}
              <div className="relative w-full sm:w-auto">
                <details className="group">
                  <summary className="flex h-11 w-full cursor-pointer list-none items-center justify-center gap-2 rounded-lg border border-[#C5D5E8] bg-white px-5 text-sm font-semibold text-[#0F2F8F] transition hover:bg-[#F2F7FC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8] sm:w-auto">
                    Export
                    <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                  </summary>

                  <div className="absolute right-0 z-30 mt-2 w-full overflow-hidden rounded-lg border border-[#E3EBF5] bg-white py-1 shadow-lg sm:w-52">
                    <button
                      type="button"
                      onClick={exportToExcel}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[#334155] transition hover:bg-[#F2F7FC] hover:text-[#1E4FD8]"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      Export to Excel (.xlsx)
                    </button>

                    <button
                      type="button"
                      onClick={exportToPDF}
                      className="flex w-full items-center gap-3 border-t border-[#EDF1F6] px-4 py-3 text-left text-sm text-[#334155] transition hover:bg-[#F2F7FC] hover:text-[#1E4FD8]"
                    >
                      <FileText className="h-4 w-4" />
                      Export to PDF
                    </button>
                  </div>
                </details>
              </div>

              {/* ADD PATIENT */}
              <button
                type="button"
                onClick={openAddPatientModal}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white shadow-[0_2px_6px_rgba(30,79,216,0.22)] transition hover:bg-[#1741B8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8] sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                Add Patient
              </button>
            </div>
          </div>

          {/* ERROR */}
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B42318]"
            >
              {error}
            </div>
          )}

          {/* PATIENT TABLE */}
          <section className="overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-sm">
            {/* TABLE HEADER */}
            <div className="flex flex-col gap-2 border-b border-[#EDF1F6] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#0F172A]">
                  Registered Patients
                </h2>

                <span
                  role="status"
                  aria-live="polite"
                  className="text-sm font-medium text-[#4A607D]"
                >
                  · {filteredPatients.length}{" "}
                  {filteredPatients.length === 1 ? "patient" : "patients"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs text-[#64748B]">
                  Patient records are displayed below.
                </p>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-semibold text-[#1E4FD8] transition hover:text-[#1741B8] hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>

            {/* MOBILE SCROLL HINT */}
            <div className="border-b border-[#EDF1F6] bg-[#FAFBFD] px-4 py-2 text-xs text-[#64748B] md:hidden">
              Swipe left or right to view more details.
            </div>

            {/* TABLE */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-collapse text-sm">
                <thead className="bg-[#F7F9FC]">
                  <tr className="text-center">
                    <th className="min-w-[130px] whitespace-nowrap px-4 py-3 text-center text-sm font-bold uppercase tracking-[0.06em] text-[#475569] sm:px-5">
                      <button
                        type="button"
                        onClick={handlePatientIdSort}
                        aria-label={`Sort by Patient ID${isPatientIdSortActive ? (patientIdSort === "asc" ? ", ascending" : ", descending") : ""}`}
                        title="Sort by Patient ID"
                        className="inline-flex items-center justify-center gap-2 rounded-md transition hover:text-[#1E4FD8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E4FD8]"
                      >
                        PATIENT ID
                        <span aria-hidden="true" className="text-xs">
                          {isPatientIdSortActive
                            ? patientIdSort === "asc"
                              ? "↑"
                              : "↓"
                            : "↕"}
                        </span>
                      </button>
                    </th>

                    <th className="min-w-[180px] whitespace-nowrap px-4 py-3 text-center text-sm font-bold uppercase tracking-[0.06em] text-[#475569] sm:px-5">
                      Full Name
                    </th>
                    {renderFilterHeader("program")}
                    {renderFilterHeader("grade")}
                    {renderFilterHeader("section")}
                    {renderFilterHeader("gender")}

                    <th className="whitespace-nowrap px-5 py-3 text-center align-middle text-sm font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#EDF1F6]">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-6 py-14 text-center text-sm text-[#64748B]"
                      >
                        <div className="flex flex-col items-center gap-3">
                          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#DCE9FA] border-t-[#1E4FD8]" />
                          Loading patient records...
                        </div>
                      </td>
                    </tr>
                  ) : filteredPatients.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-14 text-center">
                        <div className="mx-auto flex max-w-sm flex-col items-center">
                          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F0F9] text-[#1E4FD8]">
                            <Users className="h-6 w-6" />
                          </div>

                          <p className="text-sm font-semibold text-[#334155]">
                            No patients found
                          </p>

                          <p className="mt-1 text-sm text-[#64748B]">
                            {hasActiveFilters
                              ? "Try changing or clearing your search filters."
                              : "Add a patient to begin building the clinic record."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedPatients.map((patient) => (
                      <tr
                        key={patient.id}
                        onClick={() => {
                          window.location.href = `/patients/${patient.id}`;
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            window.location.href = `/patients/${patient.id}`;
                          }
                        }}
                        tabIndex={0}
                        role="link"
                        aria-label={`View ${getPatientName(patient)}'s record`}
                        className="cursor-pointer transition-colors hover:bg-[#F2F7FC] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1E4FD8]"
                      >
                        {/* PATIENT ID */}
                        <td className="whitespace-nowrap px-4 py-3.5 text-center text-sm text-[#334155] sm:px-5">
                          {patient.patientCode || "—"}
                        </td>

                        {/* FULL NAME */}
                        <td className="whitespace-nowrap px-4 py-3.5 text-center text-sm font-medium text-[#334155]">
                          {getPatientName(patient)}
                        </td>

                        {/* PROGRAM */}
                        <td className="px-4 py-3.5 text-center text-sm text-[#334155]">
                          {patient.program ? patient.program.toUpperCase() : "—"}
                        </td>

                        {/* YEAR LEVEL */}
                        <td className="whitespace-nowrap px-4 py-3.5 text-center text-sm text-[#334155]">
                          {formatYearLevel(patient.grade) || "—"}
                        </td>

                        {/* SECTION */}
                        <td className="whitespace-nowrap px-4 py-3.5 text-center text-sm text-[#334155]">
                          {capitalizeWords(patient.section) || "—"}
                        </td>

                        {/* GENDER */}
                        <td className="whitespace-nowrap px-4 py-3.5 text-center text-sm text-[#334155]">
                          {capitalizeWords(patient.sex) || "—"}
                        </td>

                        {/* ACTIONS */}
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleArchive(patient);
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E8C4C0] bg-[#FDF3F2] px-3.5 text-xs font-bold text-[#9F2A1F] transition hover:bg-[#FCE7E5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B42318]"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* TABLE FOOTER */}
            {!loading && filteredPatients.length > 0 && (
              <div className="flex flex-col gap-4 border-t border-[#EDF1F6] bg-[#FAFBFD] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <p className="text-sm text-[#475569]">
                  Showing{" "}
                  <span className="font-semibold text-[#0F172A]">
                    {showingStart}
                  </span>
                  {" – "}
                  <span className="font-semibold text-[#0F172A]">
                    {showingEnd}
                  </span>
                  {" of "}
                  <span className="font-semibold text-[#0F172A]">
                    {filteredPatients.length}
                  </span>
                  {" patients"}
                </p>

                {totalPages > 1 && (
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <button
                      type="button"
                      onClick={goToPreviousPage}
                      disabled={validPage === 1}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#D3DBE6] bg-white px-3 text-sm font-semibold text-[#334155] transition hover:bg-[#F2F7FC] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </button>

                    <span className="px-2 text-sm text-[#475569]">
                      Page{" "}
                      <span className="font-bold text-[#0F2F8F]">
                        {validPage}
                      </span>
                      {" of "}
                      <span className="font-semibold text-[#0F172A]">
                        {totalPages}
                      </span>
                    </span>

                    <button
                      type="button"
                      onClick={goToNextPage}
                      disabled={validPage === totalPages}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#D3DBE6] bg-white px-3 text-sm font-semibold text-[#334155] transition hover:bg-[#F2F7FC] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* FILTER POPUP */}
          {openFilter &&
            filterPosition &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                ref={filterPopupRef}
                className="fixed z-[100] w-[240px] rounded-lg border border-[#E3EBF5] bg-white p-3 shadow-xl"
                style={{
                  top: filterPosition.top,
                  left: filterPosition.left,
                }}
              >
                {openFilter === "program" ? (
                  <select
                    id="column-filter-input"
                    value={columnFilters.program}
                    onChange={(event) => {
                      handleColumnFilterChange("program", event.target.value);
                      closeFilterPopup();
                    }}
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                  >
                    <option value="">All Programs</option>
                    {PROGRAM_OPTIONS.map((program) => (
                      <option key={program} value={program}>
                        {program}
                      </option>
                    ))}
                  </select>
                ) : openFilter === "grade" ? (
                  <select
                    id="column-filter-input"
                    value={columnFilters.grade}
                    onChange={(event) => {
                      handleColumnFilterChange("grade", event.target.value);
                      closeFilterPopup();
                    }}
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                  >
                    <option value="">All Year Levels</option>
                    {YEAR_LEVEL_OPTIONS.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                ) : openFilter === "section" ? (
                  <select
                    id="column-filter-input"
                    value={columnFilters.section}
                    onChange={(event) => {
                      handleColumnFilterChange("section", event.target.value);
                      closeFilterPopup();
                    }}
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                  >
                    <option value="">All Sections</option>
                    {SECTION_OPTIONS.map((section) => (
                      <option key={section} value={section}>
                        {section}
                      </option>
                    ))}
                  </select>
                ) : openFilter === "gender" ? (
                  <select
                    id="column-filter-input"
                    value={columnFilters.gender}
                    onChange={(event) => {
                      handleColumnFilterChange("gender", event.target.value);
                      closeFilterPopup();
                    }}
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                  >
                    <option value="">All Genders</option>
                    {GENDER_OPTIONS.map((gender) => (
                      <option key={gender} value={gender}>
                        {gender}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    ref={filterInputRef}
                    id="column-filter-input"
                    type="text"
                    autoComplete="off"
                    placeholder="Enter filter value..."
                    value={columnFilters[openFilter]}
                    onChange={(event) =>
                      handleColumnFilterChange(openFilter, event.target.value)
                    }
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                  />
                )}

                <div className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      handleColumnFilterChange(openFilter, "");
                      closeFilterPopup();
                    }}
                    className="text-xs font-semibold text-[#64748B] transition hover:text-[#1E4FD8]"
                  >
                    Clear
                  </button>
                </div>
              </div>,
              document.body
            )}

          {/* IMPORT MASTER LIST MODAL */}
          {isImportOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-3 backdrop-blur-[2px] sm:p-5"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  closeImportModal();
                }
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="import-modal-title"
                className="flex max-h-[92vh] w-full max-w-7xl flex-col overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-2xl"
              >
                {/* MODAL HEADER */}
                <div className="flex shrink-0 items-center justify-between border-b border-[#EDF1F6] px-5 py-4 sm:px-6">
                  <div>
                    <h2
                      id="import-modal-title"
                      className="text-lg font-bold text-[#0F2F8F]"
                    >
                      Import Master List
                    </h2>

                    <p className="mt-1 text-xs text-[#64748B]">
                      Select an Excel file to automatically preview student records.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={closeImportModal}
                    disabled={isImporting || isPreviewing}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label="Close import window"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* MODAL CONTENT */}
                <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
                  <div className="mb-5">
                    <label
                      htmlFor="master-list-file"
                      className="mb-2 block text-sm font-semibold text-[#334155]"
                    >
                      Excel File
                    </label>

                    <input
                      id="master-list-file"
                      type="file"
                      accept=".xlsx"
                      disabled={isImporting || isPreviewing}
                      onChange={(event) => {
                        const file = event.target.files?.[0] || null;

                        setImportFile(file);
                        setImportError("");
                        setImportPreview([]);
                        setImportPreviewPage(1);
                        setImportResult(null);
                        setImportProgress(0);

                        if (file) {
                          void handlePreviewImport(file);
                        }
                      }}
                      className="block w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#334155] file:mr-3 file:rounded-md file:border-0 file:bg-[#E8F0F9] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#1E4FD8] hover:file:bg-[#DCE9FA] focus:outline-none focus:ring-[3px] focus:ring-[#BBD3EC] disabled:cursor-not-allowed disabled:opacity-50"
                    />

                    {importFile && (
                      <p className="mt-2 text-sm text-[#475569]">
                        Selected file:{" "}
                        <span className="font-semibold text-[#0F172A]">
                          {importFile.name}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* PREVIEW LOADING */}
                  {isPreviewing && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mb-4 flex items-center gap-3 rounded-lg border border-[#DCE9FA] bg-[#F2F7FC] px-4 py-4"
                    >
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#DCE9FA] border-t-[#1E4FD8]" />
                      <p className="text-sm font-medium text-[#0F2F8F]">
                        Reading Excel file and preparing preview...
                      </p>
                    </div>
                  )}

                  {/* ERROR */}
                  {importError && (
                    <div
                      role="alert"
                      className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#B42318]"
                    >
                      {importError}
                    </div>
                  )}

                  {/* PREVIEW TABLE */}
                  {importPreview.length > 0 ? (
                    <div className="space-y-4">
                      {/* PREVIEW SUMMARY */}
                      <div className="flex flex-col gap-2 rounded-lg border border-[#B9E4D9] bg-[#E4F5F1] p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-[#0B4F4A]">
                            Preview ready
                          </p>

                          <p className="mt-1 text-sm text-[#27665E]">
                            {importPreview.length} active student records found
                            in the first worksheet.
                          </p>
                        </div>

                        <span className="w-fit rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-[#0B4F4A]">
                          {importPreview.length} records
                        </span>
                      </div>

                      {/* PRIVACY NOTICE */}
                      <div className="rounded-lg border border-[#DCE9FA] bg-[#F2F7FC] px-4 py-3">
                        <p className="text-xs leading-relaxed text-[#475569]">
                          <span className="font-semibold text-[#0F2F8F]">
                            Privacy notice:
                          </span>{" "}
                          Student names are automatically redacted in this
                          preview. The original names remain unchanged in the
                          parsed import data.
                        </p>
                      </div>

                      {/* TABLE TITLE AND PAGE INFO */}
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <h3 className="text-sm font-bold text-[#0F172A]">
                          Student Records
                        </h3>

                        <p className="text-xs text-[#64748B]">
                          Showing {importPreviewStartIndex + 1}–
                          {Math.min(
                            importPreviewStartIndex +
                              IMPORT_PREVIEW_ITEMS_PER_PAGE,
                            importPreview.length
                          )}{" "}
                          of {importPreview.length} records
                        </p>
                      </div>

                      {/* SCROLLABLE TABLE */}
                      <div className="max-h-[420px] overflow-auto rounded-lg border border-[#E3EBF5]">
                        <table className="w-full min-w-[1150px] border-collapse text-sm">
                          <thead className="sticky top-0 z-10 bg-[#F7F9FC]">
                            <tr>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-[#475569]">
                                No.
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Student ID
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Last Name
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-[#475569]">
                                First Name
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Middle Name
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Gender
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Program
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Year Level
                              </th>
                              <th className="whitespace-nowrap border-b border-[#E3EBF5] px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-[#475569]">
                                Section
                              </th>
                            </tr>
                          </thead>

                          <tbody className="divide-y divide-[#EDF1F6]">
                            {paginatedImportPreview.map(
                              (student, index) => {
                                const recordNumber =
                                  importPreviewStartIndex + index + 1;

                                return (
                                  <tr
                                    key={`${String(student.studentId)}-${recordNumber}`}
                                    className="transition-colors hover:bg-[#F8FAFC]"
                                  >
                                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-[#64748B]">
                                      {recordNumber}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-left text-sm font-medium text-[#334155]">
                                      {String(student.studentId ?? "—")}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-left text-sm text-[#334155]">
                                      {redactPreviewName(student.lastName)}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-left text-sm text-[#334155]">
                                      {redactPreviewName(student.firstName)}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-left text-sm text-[#334155]">
                                      {redactPreviewName(student.middleName)}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-[#334155]">
                                      {String(student.sex ?? "—")}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm font-medium text-[#334155]">
                                      {String(student.program ?? "—")}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-[#334155]">
                                      {formatYearLevel(String(student.grade ?? "")) || "—"}
                                    </td>

                                    <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-[#334155]">
                                      {String(student.section ?? "—")}
                                    </td>
                                  </tr>
                                );
                              }
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* PREVIEW PAGINATION */}
                      {importPreviewTotalPages > 1 && (
                        <div className="flex flex-col gap-3 border-t border-[#EDF1F6] pt-4 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-sm text-[#475569]">
                            Page{" "}
                            <span className="font-bold text-[#0F2F8F]">
                              {validImportPreviewPage}
                            </span>{" "}
                            of{" "}
                            <span className="font-semibold text-[#0F172A]">
                              {importPreviewTotalPages}
                            </span>
                          </p>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={goToPreviousImportPreviewPage}
                              disabled={validImportPreviewPage === 1 || isImporting}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#D3DBE6] bg-white px-3 text-sm font-semibold text-[#334155] transition hover:bg-[#F2F7FC] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <ChevronLeft className="h-4 w-4" />
                              Previous
                            </button>

                            <button
                              type="button"
                              onClick={goToNextImportPreviewPage}
                              disabled={
                                validImportPreviewPage ===
                                  importPreviewTotalPages || isImporting
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#D3DBE6] bg-white px-3 text-sm font-semibold text-[#334155] transition hover:bg-[#F2F7FC] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Next
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      {/* IMPORT PROGRESS */}
                      {isImporting && (
                        <div
                          role="status"
                          aria-live="polite"
                          className="rounded-lg border border-[#DCE9FA] bg-[#F2F7FC] px-4 py-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-semibold text-[#0F2F8F]">
                              Importing patient records...
                            </p>

                            <p className="text-sm font-semibold text-[#1E4FD8]">
                              {importProgress} / {importPreview.length}
                            </p>
                          </div>

                          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#DCE9FA]">
                            <div
                              className="h-full rounded-full bg-[#1E4FD8] transition-all"
                              style={{
                                width: `${
                                  (importProgress / importPreview.length) * 100
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    !importError &&
                    !isPreviewing && (
                      <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#FAFBFD] px-5 py-12 text-center">
                        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F0F9] text-[#1E4FD8]">
                          <FileSpreadsheet className="h-6 w-6" />
                        </div>

                        <p className="text-sm font-semibold text-[#334155]">
                          No preview available yet
                        </p>

                        <p className="mt-1 text-sm text-[#64748B]">
                          Select an Excel file to automatically preview its
                          student records.
                        </p>
                      </div>
                    )
                  )}
                </div>

                {/* MODAL FOOTER */}
                <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#EDF1F6] bg-white px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
                  <button
                    type="button"
                    onClick={closeImportModal}
                    disabled={isImporting || isPreviewing}
                    className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#334155] transition hover:bg-[#F7F9FC] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    onClick={handleImportRecords}
                    disabled={
                      importPreview.length === 0 ||
                      isImporting ||
                      isPreviewing
                    }
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white transition hover:bg-[#1741B8] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isImporting ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        Importing...
                      </>
                    ) : (
                      <>
                        <Users className="h-4 w-4" />
                        Import Records
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ADD PATIENT MODAL */}
          {isAddPatientOpen && (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[2px]"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  closeAddPatientModal();
                }
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="add-patient-modal-title"
                className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#E3EBF5] bg-white shadow-2xl"
              >
                {/* MODAL HEADER */}
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#EDF1F6] bg-white px-5 py-4 sm:px-7">
                  <div>
                    <h2
                      id="add-patient-modal-title"
                      className="text-lg font-bold text-[#0F2F8F]"
                    >
                      Add Patient
                    </h2>

                    <p className="mt-1 text-sm text-[#64748B]">
                      Create a new school clinic patient record.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={closeAddPatientModal}
                    disabled={isSavingPatient}
                    aria-label="Close Add Patient modal"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-50"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* FORM */}
                <form
                  onSubmit={handleAddPatientSubmit}
                  className="p-4 sm:p-5"
                >
                  {/* PATIENT INFORMATION */}
                  <div className="mb-5">
                    <h3 className="mb-4 text-lg font-bold text-[#0F2F8F]">
                      Patient Information
                    </h3>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <label
                          htmlFor="add-patient-patientType"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Patient Type <span className="text-red-500">*</span>
                        </label>
                        <select
                          id="add-patient-patientType"
                          name="patientType"
                          value={patientForm.patientType}
                          onChange={handlePatientFormChange}
                          required
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        >
                          <option value="Student">Student</option>
                          <option value="Others">Others</option>
                        </select>
                      </div>

                      {/* OTHER PATIENT TYPE */}
                      {patientForm.patientType === "Others" && (
                        <div>
                          <label
                            htmlFor="add-patient-otherPatientType"
                            className="mb-1 block text-xs font-semibold text-[#334155]"
                          >
                            Other Patient Type{" "}
                            <span className="text-red-500">*</span>
                          </label>

                          <select
                            id="add-patient-otherPatientType"
                            name="otherPatientType"
                            value={patientForm.otherPatientType}
                            onChange={handlePatientFormChange}
                            required
                            className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                          >
                            <option value="">Select category</option>
                            <option value="VISITOR">Visitor</option>
                            <option value="STAFF">Staff</option>
                            <option value="FACULTY">Faculty</option>
                          </select>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="add-patient-firstName"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          First Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="add-patient-firstName"
                          type="text"
                          name="firstName"
                          value={patientForm.firstName}
                          onChange={handlePatientFormChange}
                          required
                          placeholder="Enter first name"
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="add-patient-middleName"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Middle Name
                        </label>
                        <input
                          id="add-patient-middleName"
                          type="text"
                          name="middleName"
                          value={patientForm.middleName}
                          onChange={handlePatientFormChange}
                          placeholder="Enter middle name"
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="add-patient-lastName"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Last Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="add-patient-lastName"
                          type="text"
                          name="lastName"
                          value={patientForm.lastName}
                          onChange={handlePatientFormChange}
                          required
                          placeholder="Enter last name"
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="add-patient-dateOfBirth"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Date of Birth
                        </label>
                        <input
                          id="add-patient-dateOfBirth"
                          type="date"
                          name="dateOfBirth"
                          value={patientForm.dateOfBirth}
                          onChange={handlePatientFormChange}
                          max={new Date().toLocaleDateString("en-CA")}
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="add-patient-age"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Age
                        </label>
                        <input
                          id="add-patient-age"
                          type="number"
                          name="age"
                          value={patientForm.age}
                          readOnly
                          placeholder="Automatically calculated"
                          className="h-10 w-full cursor-not-allowed rounded-lg border border-[#CBD5E1] bg-[#F7F9FC] px-3 text-sm text-[#64748B] outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="add-patient-gender"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Gender
                        </label>
                        <select
                          id="add-patient-gender"
                          name="sex"
                          value={patientForm.sex}
                          onChange={handlePatientFormChange}
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        >
                          <option value="">Select gender</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Prefer not to say">Prefer not to say</option>
                        </select>
                      </div>

                      {patientForm.patientType === "Student" && (
                        <>
                          <div>
                            <label
                              htmlFor="add-patient-program"
                              className="mb-1 block text-xs font-semibold text-[#334155]"
                            >
                              Program
                            </label>
                            <input
                              id="add-patient-program"
                              type="text"
                              name="program"
                              value={patientForm.program}
                              onChange={handlePatientFormChange}
                              placeholder="e.g. BS Nursing"
                              className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="add-patient-grade"
                              className="mb-1 block text-xs font-semibold text-[#334155]"
                            >
                              Year Level
                            </label>
                            <input
                              id="add-patient-grade"
                              type="text"
                              name="grade"
                              value={patientForm.grade}
                              onChange={handlePatientFormChange}
                              placeholder="e.g. 1st Year"
                              className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="add-patient-section"
                              className="mb-1 block text-xs font-semibold text-[#334155]"
                            >
                              Section
                            </label>
                            <input
                              id="add-patient-section"
                              type="text"
                              name="section"
                              value={patientForm.section}
                              onChange={handlePatientFormChange}
                              placeholder="e.g. Bloc 1"
                              className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                            />
                          </div>
                        </>
                      )}

                      <div>
                        <label
                          htmlFor="add-patient-contactNumber"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Contact Number
                        </label>
                        <input
                          id="add-patient-contactNumber"
                          type="tel"
                          inputMode="numeric"
                          name="contactNumber"
                          value={patientForm.contactNumber}
                          onChange={handlePatientFormChange}
                          maxLength={11}
                          placeholder="09XXXXXXXXX"
                          className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label
                          htmlFor="add-patient-address"
                          className="mb-1 block text-xs font-semibold text-[#334155]"
                        >
                          Address
                        </label>
                        <textarea
                          id="add-patient-address"
                          name="address"
                          value={patientForm.address}
                          onChange={handlePatientFormChange}
                          rows={2}
                          placeholder="Enter patient's address"
                          className="w-full resize-y rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm leading-5 text-[#334155] outline-none transition focus:border-[#1E4FD8] focus:ring-2 focus:ring-[#BBD3EC]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* SUCCESS */}
                  {addPatientMessage && (
                    <div
                      role="status"
                      className="mb-5 rounded-lg border border-[#B9E4D9] bg-[#E4F5F1] px-4 py-3 text-sm text-[#0B4F4A]"
                    >
                      {addPatientMessage}
                    </div>
                  )}

                  {/* ERROR */}
                  {addPatientError && (
                    <div
                      role="alert"
                      className="mb-5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B42318]"
                    >
                      {addPatientError}
                    </div>
                  )}

                  {/* BUTTONS */}
                  <div className="flex flex-col-reverse gap-2 border-t border-[#EDF1F6] pt-5 sm:flex-row sm:justify-end">
                    <button
                      type="submit"
                      disabled={isSavingPatient}
                      className="h-11 rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white transition hover:bg-[#1741B8] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSavingPatient ? "Saving..." : "Save Patient"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ARCHIVE CONFIRMATION MODAL */}
          {patientToArchive && (
            <div
              className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[2px]"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  closeArchiveModal();
                }
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="archive-modal-title"
                className="w-full max-w-md overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-2xl"
              >
                {/* MODAL CONTENT */}
                <div className="px-6 pb-5 pt-7 text-center">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#FDF3F2]">
                    <Archive className="h-7 w-7 text-[#B42318]" />
                  </div>

                  <h2
                    id="archive-modal-title"
                    className="text-xl font-bold text-[#0F2F8F]"
                  >
                    Archive Patient?
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
                    Are you sure you want to archive this patient record?
                  </p>

                  <p className="mt-2 text-sm font-semibold text-[#334155]">
                    {patientToArchive.firstName}{" "}
                    {patientToArchive.middleName
                      ? `${patientToArchive.middleName} `
                      : ""}
                    {patientToArchive.lastName}
                  </p>

                  <p className="mt-3 text-xs leading-relaxed text-[#64748B]">
                    This patient will be removed from the active patient
                    list. The archived record will remain in the system.
                  </p>
                </div>

                {/* ERROR */}
                {archiveError && (
                  <div
                    role="alert"
                    className="mx-6 mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B42318]"
                  >
                    {archiveError}
                  </div>
                )}

                {/* MODAL BUTTONS */}
                <div className="flex flex-col-reverse gap-2 border-t border-[#EDF1F6] bg-[#FAFBFD] px-6 py-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeArchiveModal}
                    disabled={isArchiving}
                    className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-5 text-sm font-semibold text-[#334155] transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    onClick={confirmArchive}
                    disabled={isArchiving}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#B42318] px-5 text-sm font-semibold text-white transition hover:bg-[#912018] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Archive className="h-4 w-4" />
                    {isArchiving ? "Archiving..." : "Confirm Archive"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ARCHIVE SUCCESS MODAL */}
          {isArchiveSuccessOpen && (
            <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[2px]">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="archive-success-title"
                className="w-full max-w-md overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-2xl"
              >
                <div className="px-6 pb-6 pt-8 text-center">
                  <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#E4F5F1]">
                    <CheckCircle2 className="h-9 w-9 text-[#0B8F6A]" />
                  </div>

                  <h2
                    id="archive-success-title"
                    className="text-xl font-bold text-[#0F2F8F]"
                  >
                    Patient Archived!
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
                    The patient record has been successfully archived.
                  </p>
                </div>

                <div className="border-t border-[#EDF1F6] bg-[#FAFBFD] px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setIsArchiveSuccessOpen(false)}
                    className="h-10 w-full rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white transition hover:bg-[#1741B8]"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* IMPORT RESULT MODAL */}
          {isImportSuccessOpen && importResult && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[2px]">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="import-result-title"
                className="w-full max-w-md overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-2xl"
              >
                <div className="px-6 pb-5 pt-8 text-center">
                  <div
                    className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${
                      importResult.failed === 0
                        ? "bg-[#E4F5F1]"
                        : importResult.imported === 0
                          ? "bg-[#FDF3F2]"
                          : "bg-[#FFF7E6]"
                    }`}
                  >
                    {importResult.failed === 0 ? (
                      <CheckCircle2 className="h-9 w-9 text-[#0B8F6A]" />
                    ) : (
                      <X
                        className={`h-9 w-9 ${
                          importResult.imported === 0
                            ? "text-[#B42318]"
                            : "text-[#B7791F]"
                        }`}
                      />
                    )}
                  </div>

                  <h2
                    id="import-result-title"
                    className="text-xl font-bold text-[#0F2F8F]"
                  >
                    {importResult.failed === 0
                      ? "Import Successful!"
                      : importResult.imported === 0
                        ? "Import Failed"
                        : "Import Completed with Errors"}
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
                    {importResult.failed === 0
                      ? "All student records have been successfully imported."
                      : importResult.imported === 0
                        ? "No student records could be imported. Please review the errors below."
                        : "Some student records were imported, but others could not be saved."}
                  </p>
                </div>

                {/* IMPORT SUMMARY */}
                <div className="grid grid-cols-2 gap-3 px-6 pb-5">
                  <div className="rounded-lg border border-[#B9E4D9] bg-[#E4F5F1] px-4 py-3 text-center">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#27665E]">
                      Imported
                    </p>
                    <p className="mt-1 text-2xl font-bold text-[#0B4F4A]">
                      {importResult.imported}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-center">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#B42318]">
                      Failed
                    </p>
                    <p className="mt-1 text-2xl font-bold text-[#B42318]">
                      {importResult.failed}
                    </p>
                  </div>
                </div>

                {/* FAILED RECORD DETAILS */}
                {importResult.failed > 0 && (
                  <div className="mx-6 mb-5 rounded-lg border border-[#FECACA] bg-white p-3">
                    <p className="mb-2 text-sm font-bold text-[#B42318]">
                      Records that could not be imported
                    </p>

                    <div className="max-h-48 space-y-2 overflow-y-auto">
                      {importResult.failures.slice(0, 10).map((failure) => (
                        <div
                          key={`${failure.recordNumber}-${failure.studentId}`}
                          className="border-b border-[#EDF1F6] pb-2 last:border-0 last:pb-0"
                        >
                          <p className="text-xs font-semibold text-[#334155]">
                            Record {failure.recordNumber} · Student ID:{" "}
                            {failure.studentId}
                          </p>

                          <p className="mt-0.5 text-xs text-[#B42318]">
                            {failure.message}
                          </p>
                        </div>
                      ))}
                    </div>

                    {importResult.failures.length > 10 && (
                      <p className="mt-2 text-xs text-[#64748B]">
                        And {importResult.failures.length - 10} more failed
                        records.
                      </p>
                    )}
                  </div>
                )}

                {/* RESULT MODAL BUTTON */}
                <div className="border-t border-[#EDF1F6] bg-[#FAFBFD] px-6 py-4">
                  <button
                    type="button"
                    onClick={closeImportResultModal}
                    className="h-10 w-full rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white transition hover:bg-[#1741B8]"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
