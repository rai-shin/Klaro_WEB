
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Search,
  SlidersHorizontal,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Upload,
  Plus,
  Archive,
  Eye,
  X,
  Users,
} from "lucide-react";

import AppLayout from "@/components/AppLayout";

type Patient = {
  id: number;
  studentId: string;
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

const ITEMS_PER_PAGE = 10;

export default function PatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [programFilter, setProgramFilter] = useState("all");
  const [yearLevelFilter, setYearLevelFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  // IMPORT STATES
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<Record<string, unknown>[]>([]);
  const [importError, setImportError] = useState("");

  // FILTER OPTIONS
  const programOptions = Array.from(
    new Set(
      patients
        .map((patient) => patient.program)
        .filter((value): value is string => Boolean(value))
    )
  ).sort();

  const yearLevelOptions = Array.from(
    new Set(
      patients
        .map((patient) => patient.grade)
        .filter((value): value is string => Boolean(value))
    )
  ).sort();

  const genderOptions = Array.from(
    new Set(
      patients
        .map((patient) => patient.sex)
        .filter((value): value is string => Boolean(value))
    )
  ).sort();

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

  // FILTER PATIENTS
  const filteredPatients = patients.filter((patient) => {
    const searchValue = search.toLowerCase().trim();

    const fullName =
      `${patient.firstName} ${
        patient.middleName ?? ""
      } ${patient.lastName}`.toLowerCase();

    const matchesSearch =
      fullName.includes(searchValue) ||
      patient.studentId.toLowerCase().includes(searchValue) ||
      (patient.program ?? "").toLowerCase().includes(searchValue) ||
      (patient.grade ?? "").toLowerCase().includes(searchValue) ||
      (patient.section ?? "").toLowerCase().includes(searchValue);

    const matchesProgram =
      programFilter === "all" || patient.program === programFilter;

    const matchesYearLevel =
      yearLevelFilter === "all" || patient.grade === yearLevelFilter;

    const matchesGender =
      genderFilter === "all" || patient.sex === genderFilter;

    return (
      matchesSearch &&
      matchesProgram &&
      matchesYearLevel &&
      matchesGender
    );
  });

  // PAGINATION
  const totalPages = Math.ceil(filteredPatients.length / ITEMS_PER_PAGE);

  const validPage = Math.min(currentPage, Math.max(totalPages, 1));

  const startIndex = (validPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;

  const paginatedPatients = filteredPatients.slice(startIndex, endIndex);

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
        "Patient ID": patient.studentId,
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

      XLSX.utils.book_append_sheet(workbook, worksheet, "Master List");
      XLSX.writeFile(workbook, "Klaro_Master_List.xlsx");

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
      doc.text("Klaro - Master List", 14, 15);

      doc.setFontSize(9);
      doc.text(`Total Patients: ${filteredPatients.length}`, 14, 22);

      const tableData = filteredPatients.map((patient) => [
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

      doc.save("Klaro_Master_List.pdf");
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

  // PATIENT NAME
  function getPatientName(patient: Patient) {
    return [
      patient.lastName,
      `${patient.firstName} ${patient.middleName ?? ""}`.trim(),
    ]
      .filter(Boolean)
      .join(", ");
  }

  // PATIENT INITIALS
  function getPatientInitials(patient: Patient) {
    const firstInitial = patient.firstName.charAt(0);
    const lastInitial = patient.lastName.charAt(0);

    return `${firstInitial}${lastInitial}`.toUpperCase();
  }

  return (
    <AppLayout>
      <div className="min-h-screen bg-[#F7F9FC] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">

          {/* PAGE HEADER */}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#0F2F8F] sm:text-[28px]">
                Patient List
              </h1>

              <p className="mt-1 text-sm text-[#4A607D] sm:text-[15px]">
                Search, register and manage school clinic patients.
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">

              {/* EXPORT DROPDOWN */}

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

              {/* IMPORT MASTER LIST */}

              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#C5D5E8] bg-white px-5 text-sm font-semibold text-[#0F2F8F] transition hover:bg-[#F2F7FC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8] sm:w-auto"
              >
                <Upload className="h-4 w-4" />
                Import Master List
              </button>

              {/* ARCHIVED PATIENTS */}

              <Link
                href="/patients/archived"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#C5D5E8] bg-white px-5 text-sm font-semibold text-[#0F2F8F] transition hover:bg-[#F2F7FC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8] sm:w-auto"
              >
                <Archive className="h-4 w-4" />
                Archived Patients
              </Link>

              {/* ADD PATIENT */}

              <Link
                href="/patients/add"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white shadow-[0_2px_6px_rgba(30,79,216,0.22)] transition hover:bg-[#1741B8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8] sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                Add Patient
              </Link>
            </div>
          </div>

          {/* SEARCH AND FILTERS */}

          <section
            className="flex flex-col gap-4 rounded-xl border border-[#E3EBF5] bg-white p-4 shadow-sm sm:p-5"
            role="search"
            aria-label="Search and filter patients"
          >
            {/* SEARCH */}

            <div className="relative">
              <label htmlFor="patient-search" className="sr-only">
                Search patients
              </label>

              <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#4A607D]" />

              <input
                id="patient-search"
                type="search"
                autoComplete="off"
                placeholder="Search by name, Student ID, program, year or section"
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="h-12 w-full rounded-lg border border-[#C5D5E8] bg-white pl-11 pr-4 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC]"
              />
            </div>

            {/* FILTER LABEL */}

            <div className="flex items-center gap-2 text-xs font-bold tracking-[0.08em] text-[#4A607D]">
              <SlidersHorizontal className="h-4 w-4" />
              FILTERS
            </div>

            {/* FILTER CONTROLS */}

            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="program-filter"
                  className="text-[13px] font-semibold text-[#334155]"
                >
                  Program
                </label>

                <select
                  id="program-filter"
                  value={programFilter}
                  onChange={(e) => {
                    setProgramFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC]"
                >
                  <option value="all">All programs</option>
                  {programOptions.map((program) => (
                    <option key={program} value={program}>
                      {program}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="year-filter"
                  className="text-[13px] font-semibold text-[#334155]"
                >
                  Year Level
                </label>

                <select
                  id="year-filter"
                  value={yearLevelFilter}
                  onChange={(e) => {
                    setYearLevelFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC]"
                >
                  <option value="all">All year levels</option>
                  {yearLevelOptions.map((yearLevel) => (
                    <option key={yearLevel} value={yearLevel}>
                      {yearLevel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="gender-filter"
                  className="text-[13px] font-semibold text-[#334155]"
                >
                  Gender
                </label>

                <select
                  id="gender-filter"
                  value={genderFilter}
                  onChange={(e) => {
                    setGenderFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC]"
                >
                  <option value="all">All genders</option>
                  {genderOptions.map((gender) => (
                    <option key={gender} value={gender}>
                      {gender}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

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

              <p className="text-xs text-[#64748B]">
                Patient records are displayed below.
              </p>
            </div>

            {/* MOBILE SCROLL HINT */}

            <div className="border-b border-[#EDF1F6] bg-[#FAFBFD] px-4 py-2 text-xs text-[#64748B] md:hidden">
              Swipe left or right to view more details.
            </div>

            {/* TABLE */}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead className="bg-[#F7F9FC]">
                  <tr className="text-left">
                    <th className="whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-[0.06em] text-[#475569] sm:px-5">
                      Patient ID
                    </th>

                    <th className="whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Full Name
                    </th>

                    <th className="whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Program
                    </th>

                    <th className="whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Year Level
                    </th>

                    <th className="whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Section
                    </th>

                    <th className="whitespace-nowrap px-4 py-3 text-xs font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Gender
                    </th>

                    <th className="whitespace-nowrap px-5 py-3 text-right text-xs font-bold uppercase tracking-[0.06em] text-[#475569]">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#EDF1F6]">

                  {/* LOADING */}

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

                  /* EMPTY */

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
                            {search
                              ? "Try a different search term or adjust your filters."
                              : "Add a patient to begin building the clinic record."}
                          </p>
                        </div>
                      </td>
                    </tr>

                  /* PATIENTS */

                  ) : (
                    paginatedPatients.map((patient) => (
                      <tr
                        key={patient.id}
                        className="transition-colors hover:bg-[#F2F7FC]"
                      >
                        {/* PATIENT ID */}

                        <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                          <span className="inline-flex rounded-md bg-[#E8F0F9] px-2.5 py-1 text-xs font-bold text-[#0F2F8F]">
                            {patient.studentId}
                          </span>
                        </td>

                        {/* FULL NAME */}

                        <td className="whitespace-nowrap px-4 py-3.5">
                          <Link
                            href={`/patients/${patient.id}`}
                            className="group flex items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8]"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DCE8F5] text-xs font-extrabold text-[#0F2F8F]">
                              {getPatientInitials(patient)}
                            </span>

                            <span className="font-bold text-[#0F2F8F] transition group-hover:text-[#1E4FD8]">
                              {getPatientName(patient)}
                            </span>
                          </Link>
                        </td>

                        {/* PROGRAM */}

                        <td className="px-4 py-3.5 text-sm text-[#334155]">
                          {patient.program || "—"}
                        </td>

                        {/* YEAR LEVEL */}

                        <td className="whitespace-nowrap px-4 py-3.5">
                          {patient.grade ? (
                            <span className="inline-flex rounded-full bg-[#E4F5F1] px-3 py-1 text-xs font-bold text-[#0B4F4A]">
                              {patient.grade}
                            </span>
                          ) : (
                            <span className="text-[#64748B]">—</span>
                          )}
                        </td>

                        {/* SECTION */}

                        <td className="whitespace-nowrap px-4 py-3.5 text-sm text-[#334155]">
                          {patient.section || "—"}
                        </td>

                        {/* GENDER */}

                        <td className="whitespace-nowrap px-4 py-3.5 text-sm text-[#334155]">
                          {patient.sex || "—"}
                        </td>

                        {/* ACTIONS */}

                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Link
                              href={`/patients/${patient.id}`}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#E8F0F9] px-3.5 text-xs font-bold text-[#1E4FD8] transition hover:bg-[#DCE9FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4FD8]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </Link>

                            <button
                              type="button"
                              onClick={() => handleArchive(patient)}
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

                {/* SHOWING */}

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

                {/* PAGINATION */}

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
                {/* MODAL HEADER */}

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

                {/* MODAL DESCRIPTION */}

                <p className="mb-4 text-sm leading-relaxed text-[#475569]">
                  Select an Excel file (.xlsx) containing your student records.
                </p>

                {/* FILE INPUT */}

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

                {/* IMPORT ERROR */}

                {importError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm text-[#B42318]"
                  >
                    {importError}
                  </div>
                )}

                {/* IMPORT PREVIEW SUMMARY */}

                {importPreview.length > 0 && (
                  <div className="mt-4 rounded-lg border border-[#B9E4D9] bg-[#E4F5F1] p-3">
                    <p className="text-sm font-semibold text-[#0B4F4A]">
                      Preview ready
                    </p>

                    <p className="mt-1 text-sm text-[#27665E]">
                      {importPreview.length} active student records found in the worksheet.
                    </p>
                  </div>
                )}

                {/* MODAL ACTIONS */}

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
        </div>
      </div>
    </AppLayout>
  );
}
