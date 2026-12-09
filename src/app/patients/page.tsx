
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

const ITEMS_PER_PAGE = 5;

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

  // ADD PATIENT MODAL STATES
  const [isAddPatientOpen, setIsAddPatientOpen] = useState(false);
  const [isSavingPatient, setIsSavingPatient] = useState(false);
  const [addPatientMessage, setAddPatientMessage] = useState("");
  const [addPatientError, setAddPatientError] = useState("");
  const [patientForm, setPatientForm] =
    useState<PatientForm>(INITIAL_PATIENT_FORM);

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

  // ARCHIVE PATIENT
  async function handleArchive(patient: Patient) {
    const confirmed = window.confirm(
      `Are you sure you want to archive ${patient.firstName} ${patient.lastName}?`
    );

    if (!confirmed) return;

    try {
      const response = await fetch(`/api/patients/${patient.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ isArchived: true }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to archive patient.");
      }

      await fetchPatients();
    } catch (error) {
      console.error("Archive patient error:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Unable to archive patient."
      );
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
        "Student ID": patient.studentId,
        "Full Name": [
          patient.firstName,
          patient.middleName,
          patient.lastName,
        ]
          .filter(Boolean)
          .join(" "),
        Program: patient.program || "",
        "Year Level": patient.grade || "",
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
        patient.studentId,
        [
          patient.firstName,
          patient.middleName,
          patient.lastName,
        ]
          .filter(Boolean)
          .join(" "),
        patient.program || "—",
        patient.grade || "—",
        patient.section || "—",
        patient.sex || "—",
      ]);

      autoTable(doc, {
        startY: 28,
        head: [[
          "Patient ID",
          "Student ID",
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

  // IMPORT PREVIEW
  async function handlePreviewImport() {
    console.log("Preview Import clicked");

    if (!importFile) {
      setImportError("Please select an Excel file.");
      return;
    }

    try {
      setImportError("");
      setImportPreview([]);

      const fileBuffer = await importFile.arrayBuffer();
      const workbook = XLSX.read(fileBuffer, { type: "array" });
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

      const headerIndex = rows.findIndex((row) => {
        const cells = row.map(normalize);

        return (
          cells.includes("SN") &&
          cells.includes("STUDENT ID NUMBER") &&
          cells.includes("LAST NAME") &&
          cells.includes("FIRST NAME") &&
          cells.includes("MIDDLE NAME")
        );
      });

      if (headerIndex === -1) {
        setImportError(
          "Could not find the required student columns in the worksheet."
        );
        return;
      }

      let currentProgram = "";
      let currentSection = "";
      let skipSpecialSection = false;
      let headerFound = false;

      const activeStudents: Record<string, unknown>[] = [];

      for (let index = 0; index < rows.length; index++) {
        const row = rows[index].map(clean);

        const columnA = row[0] ?? "";
        const columnB = row[1] ?? "";
        const columnC = row[2] ?? "";
        const columnD = row[3] ?? "";
        const columnE = row[4] ?? "";

        const rowText = normalize(row.join(" "));

        if (!rowText) continue;

        if (index === headerIndex) {
          headerFound = true;
          continue;
        }

        if (/TRANSFERRED|SHIFTED|NO SHOW|INACTIVE/.test(rowText)) {
          skipSpecialSection = true;
          continue;
        }

        const sectionMatch = rowText.match(
          /\b(BS[A-Z]+|BSA|BSBA|BSTM|BSE|BSHM|BSIT|BSCS)\s+(\d+\s*-\s*\d+)\b/
        );

        if (sectionMatch) {
          currentProgram = sectionMatch[1];
          currentSection = sectionMatch[2].replace(/\s+/g, "");
          skipSpecialSection = false;
          continue;
        }

        if (!headerFound) continue;

        if (
          /^NOTE:?/.test(normalize(columnA)) ||
          rowText.startsWith("LIST OF ENROLLEES") ||
          rowText.startsWith("FIRST SEMESTER") ||
          rowText.startsWith("CARD-MRI")
        ) {
          continue;
        }

        const hasStudentData =
          columnB !== "" &&
          columnC !== "" &&
          columnD !== "";

        if (!hasStudentData || skipSpecialSection) continue;
        if (!currentProgram || !currentSection) continue;

        activeStudents.push({
          studentId: columnB,
          lastName: columnC,
          firstName: columnD,
          middleName: columnE,
          program: currentProgram,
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

      console.log("Active students parsed:", activeStudents);
      console.log("Number of active students:", activeStudents.length);
    } catch (error) {
      console.error("Excel preview error:", error);
      setImportError(
        "Unable to read this Excel file. Please check the file."
      );
    }
  }

  // CLOSE IMPORT MODAL
  function closeImportModal() {
    setIsImportOpen(false);
    setImportFile(null);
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
                          {isPatientIdSortActive ? (patientIdSort === "asc" ? "↑" : "↓") : "↕"}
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
                          {capitalizeWords(patient.grade) || "—"}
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
                                void handleArchive(patient);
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
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[2px]"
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
                className="w-full max-w-lg rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-2xl sm:p-6"
              >
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <h2
                      id="import-modal-title"
                      className="text-lg font-bold text-[#0F2F8F]"
                    >
                      Import Master List
                    </h2>

                    <p className="mt-1 text-xs text-[#64748B]">
                      Select an Excel file to preview student records.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={closeImportModal}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                    aria-label="Close import window"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <p className="mb-4 text-sm leading-relaxed text-[#475569]">
                  Select an Excel file (.xlsx) containing your student records.
                </p>

                <input
                  type="file"
                  accept=".xlsx"
                  onChange={(event) => {
                    setImportFile(event.target.files?.[0] || null);
                    setImportError("");
                    setImportPreview([]);
                  }}
                  className="block w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#334155] file:mr-3 file:rounded-md file:border-0 file:bg-[#E8F0F9] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#1E4FD8] hover:file:bg-[#DCE9FA] focus:outline-none focus:ring-[3px] focus:ring-[#BBD3EC]"
                />

                {importFile && (
                  <p className="mt-3 text-sm text-[#475569]">
                    Selected file:{" "}
                    <span className="font-semibold text-[#0F172A]">
                      {importFile.name}
                    </span>
                  </p>
                )}

                {importError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#B42318]"
                  >
                    {importError}
                  </div>
                )}

                {importPreview.length > 0 && (
                  <div className="mt-4 rounded-lg border border-[#B9E4D9] bg-[#E4F5F1] p-3">
                    <p className="text-sm font-semibold text-[#0B4F4A]">
                      Preview ready
                    </p>

                    <p className="mt-1 text-sm text-[#27665E]">
                      {importPreview.length} active student records found in
                      the worksheet.
                    </p>
                  </div>
                )}

                <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={closeImportModal}
                    className="h-10 rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#334155] transition hover:bg-[#F7F9FC]"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    onClick={handlePreviewImport}
                    disabled={!importFile}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-4 text-sm font-semibold text-white transition hover:bg-[#1741B8] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" />
                    Preview Import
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
                              placeholder="e.g. First Year"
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
        </div>
      </div>
    </AppLayout>
  );
}
