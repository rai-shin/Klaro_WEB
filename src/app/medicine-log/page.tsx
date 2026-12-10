
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Pill,
  X,
  CalendarDays,
  Menu,
  ScanLine,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import Sidebar from "@/components/Sidebar";
import LoadingScreen from "@/components/LoadingScreen";
import { MEDICINE_DICTIONARY } from "@/lib/medicine-dictionary";

type MedicineBatch = {
  id: number;
  dateIn: string;
  expirationDate: string;
  totalIn: number;
  totalOut: number;
  remaining: number;
};

type MedicineRecord = {
  id: number;
  name: string;
  totalIn: number;
  totalOut: number;
  availableStock: number;
  batches: MedicineBatch[];
};

type OcrFieldConfidence = {
  confidence: number;
  status: "HIGH" | "MODERATE" | "NEEDS_REVIEW";
  flagged: boolean;
};

type OcrMedicineEntry = {
  name_of_medicine: string;
  date_in: string;
  expiration_date: string;
  total_in: string;
  total_out: string;
};

type OcrMedicineRecord = {
  document_type: string;
  entries: OcrMedicineEntry[];
  field_confidence: Record<string, OcrFieldConfidence>[];
  unmapped_ocr_text: string[];
};

type BatchRow = MedicineBatch & {
  name: string;
  stockNumber: string;
  medicineId: number;
};

type SortKey =
  | "dateIn"
  | "expirationDate"
  | "totalIn"
  | "totalOut"
  | "remaining";

type SortDirection = "asc" | "desc";

const LOW_STOCK_THRESHOLD = 50;
const EXPIRY_WARNING_DAYS = 30;
const ITEMS_PER_PAGE = 5;

function getTodayUTC() {
  const now = new Date();

  return Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
}

function getDaysUntil(value: string) {
  const date = value.slice(0, 10);
  const [year, month, day] = date.split("-").map(Number);

  if (!year || !month || !day) return null;

  const expiration = Date.UTC(year, month - 1, day);

  return Math.ceil(
    (expiration - getTodayUTC()) / (1000 * 60 * 60 * 24)
  );
}

function formatDate(value: string) {
  return value ? value.slice(0, 10) : "—";
}

function matchMedicineFromDictionary(ocrName: string): string {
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

  const normalizedBaseName = normalizeMedicineName(normalizedOcrName);

  const matches = MEDICINE_DICTIONARY.filter(
    (medicine) =>
      normalizeMedicineName(medicine) === normalizedBaseName
  );

  return matches.length === 1 ? matches[0] : "";
}

function convertOcrDateToISO(value: string) {
  const match = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);

  if (!match) return "";

  const [, month, day, year] = match;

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

function getMedicineDetails(record: MedicineRecord) {
  const batches = [...record.batches].sort(
    (a, b) =>
      a.expirationDate.localeCompare(b.expirationDate) ||
      a.dateIn.localeCompare(b.dateIn)
  );

  const batchesWithStock = batches.filter(
    (batch) => batch.remaining > 0
  );

  const earliestBatch = batchesWithStock[0];

  const earliestUnexpiredBatch = batchesWithStock.find((batch) => {
    const days = getDaysUntil(batch.expirationDate);
    return days !== null && days >= 0;
  });

  const totalIn = batches.reduce(
    (sum, batch) => sum + batch.totalIn,
    0
  );

  const totalOut = batches.reduce(
    (sum, batch) => sum + batch.totalOut,
    0
  );

  const availableStock = batches.reduce(
    (sum, batch) => sum + batch.remaining,
    0
  );

  const dateIn = [...batches].sort(
    (a, b) => a.dateIn.localeCompare(b.dateIn)
  )[0]?.dateIn;

  const expirationBatch =
    earliestUnexpiredBatch || earliestBatch;

  const daysUntilExpiration = expirationBatch
    ? getDaysUntil(expirationBatch.expirationDate)
    : null;

  const isLowStock =
    availableStock <= LOW_STOCK_THRESHOLD;

  const isExpired =
    Boolean(earliestBatch) &&
    !earliestUnexpiredBatch;

  const isExpiringSoon =
    daysUntilExpiration !== null &&
    daysUntilExpiration >= 0 &&
    daysUntilExpiration <= EXPIRY_WARNING_DAYS;

  return {
    totalIn,
    totalOut,
    availableStock,
    dateIn,
    expirationDate: expirationBatch?.expirationDate || "",
    isLowStock,
    isExpired,
    isExpiringSoon,
    daysUntilExpiration,
  };
}

// EXISTING BATCH STATUS LOGIC — PRESERVED
function getBatchStatus(batch: MedicineBatch) {
  if (batch.remaining <= 0) {
    return {
      label: "Out of stock",
      className:
        "bg-[#F1F5F9] text-[#475569] dark:bg-gray-800 dark:text-gray-300",
    };
  }

  const days = getDaysUntil(batch.expirationDate);

  if (days !== null && days < 0) {
    return {
      label: "Expired",
      className:
        "bg-[#FDE1DE] text-[#A1271B] dark:bg-red-950/50 dark:text-red-300",
    };
  }

  if (days !== null && days <= EXPIRY_WARNING_DAYS) {
    return {
      label: `Expires in ${days} days`,
      className:
        "bg-[#FEF3C7] text-[#7A5200] dark:bg-amber-950/50 dark:text-amber-300",
    };
  }

  if (batch.remaining <= LOW_STOCK_THRESHOLD) {
    return {
      label: "Low stock",
      className:
        "bg-[#FDE1DE] text-[#A1271B] dark:bg-red-950/50 dark:text-red-300",
    };
  }

  return {
    label: "In stock",
    className:
      "bg-[#DDF3E6] text-[#1B6B3D] dark:bg-green-950/50 dark:text-green-300",
  };
}

export default function MedicineLogPage() {
  const [records, setRecords] = useState<MedicineRecord[]>([]);
  const [search, setSearch] = useState("");

  const [selectedStatus, setSelectedStatus] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] =
    useState<SortDirection>("asc");

  // PAGINATION
  const [currentPage, setCurrentPage] = useState(1);

  const [showForm, setShowForm] = useState(false);
  const [showAddDropdown, setShowAddDropdown] = useState(false);
  const [showExportDropdown, setShowExportDropdown] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [showOcrModal, setShowOcrModal] = useState(false);
  const [isOcrProcessing, setIsOcrProcessing] = useState(false);
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrRecord, setOcrRecord] =
    useState<OcrMedicineRecord | null>(null);
  const [selectedOcrEntries, setSelectedOcrEntries] =
    useState<number[]>([]);
  const [ocrError, setOcrError] = useState("");
  const [ocrSuccess, setOcrSuccess] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState("");
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    dateIn: "",
    expirationDate: "",
    totalIn: "",
  });

  // Used only when "Others" is selected in the manual form.
  const [otherMedicineName, setOtherMedicineName] = useState("");

  async function loadRecords() {
    try {
      setError("");

      const response = await fetch("/api/medicines");

      if (!response.ok) {
        const data = await response.json().catch(() => null);

        throw new Error(
          data?.message || "Failed to load medicine inventory."
        );
      }

      const data: MedicineRecord[] = await response.json();

      setRecords(data);
    } catch (err) {
      console.error("Load medicine inventory error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading inventory."
      );
    } finally {
      setIsLoading(false);
      setIsInitialLoading(false);
    }
  }

  useEffect(() => {
    loadRecords();
  }, []);

  useEffect(() => {
    if (!saveSuccess) return;

    const timeout = window.setTimeout(() => {
      setSaveSuccess("");
    }, 1000);

    return () => window.clearTimeout(timeout);
  }, [saveSuccess]);

  // RESET PAGINATION WHEN SEARCH, STATUS FILTER, OR SORTING CHANGES
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedStatus, sortKey, sortDirection]);

  function openManualForm() {
    setShowAddDropdown(false);
    setError("");
    setShowForm(true);
  }

  function openOcrForm() {
    setShowAddDropdown(false);
    setOcrError("");
    setOcrSuccess("");
    setOcrFile(null);
    setOcrRecord(null);
    setSelectedOcrEntries([]);
    setShowOcrModal(true);
  }

  async function handleOcrScan() {
    if (!ocrFile) {
      setOcrError("Please select a medicine log image first.");
      return;
    }

    try {
      setIsOcrProcessing(true);
      setOcrError("");
      setOcrSuccess("");
      setOcrRecord(null);
      setSelectedOcrEntries([]);

      const uploadData = new FormData();
      uploadData.append("file", ocrFile);

      const response = await fetch("/api/ocr/paddle", {
        method: "POST",
        body: uploadData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Medicine OCR processing failed."
        );
      }

      if (!data.is_medicine_log || !data.medicine_record) {
        throw new Error(
          "The uploaded image was not recognized as a Medicine Log."
        );
      }

      const record = data.medicine_record as OcrMedicineRecord;

      record.entries = record.entries.map((entry) => ({
        ...entry,
        name_of_medicine: matchMedicineFromDictionary(
          entry.name_of_medicine
        ),
      }));

      if (!record.entries || record.entries.length === 0) {
        throw new Error(
          "No medicine entries were detected in the uploaded image."
        );
      }

      setOcrRecord(record);
      setShowOcrModal(true);
    } catch (err) {
      console.error("Medicine OCR error:", err);

      setOcrError(
        err instanceof Error
          ? err.message
          : "Something went wrong while processing the image."
      );
    } finally {
      setIsOcrProcessing(false);
    }
  }

  function updateOcrEntry(
    index: number,
    field: keyof OcrMedicineEntry,
    value: string
  ) {
    setOcrRecord((current) => {
      if (!current) return current;

      const updatedEntries = [...current.entries];

      updatedEntries[index] = {
        ...updatedEntries[index],
        [field]: value,
      };

      return {
        ...current,
        entries: updatedEntries,
      };
    });
  }

  function toggleOcrEntry(index: number) {
    setSelectedOcrEntries((current) =>
      current.includes(index)
        ? current.filter((item) => item !== index)
        : [...current, index]
    );
  }

  async function handleSaveOcrEntries() {
    if (!ocrRecord || selectedOcrEntries.length === 0) {
      setOcrError("Please select at least one medicine entry.");
      return;
    }

    try {
      setIsSaving(true);
      setOcrError("");
      setOcrSuccess("");

      const entriesToSave = selectedOcrEntries.map((index) => {
        const entry = ocrRecord.entries[index];

        return {
          name: entry.name_of_medicine.trim(),
          dateIn: convertOcrDateToISO(entry.date_in),
          expirationDate: convertOcrDateToISO(entry.expiration_date),
          totalIn: Number(entry.total_in),
        };
      });

      for (const entry of entriesToSave) {
        if (
          !entry.name ||
          !entry.dateIn ||
          !entry.expirationDate ||
          !Number.isInteger(entry.totalIn) ||
          entry.totalIn <= 0
        ) {
          throw new Error(
            "Please check the selected entries. Medicine name, valid dates, and a positive whole-number Total In are required."
          );
        }

        if (entry.expirationDate < entry.dateIn) {
          throw new Error(
            `Expiration date cannot be earlier than Date In for ${entry.name}.`
          );
        }
      }

      for (const entry of entriesToSave) {
        const response = await fetch("/api/medicines", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(entry),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || data.message || `Failed to save ${entry.name}.`
          );
        }
      }

      await loadRecords();

      setOcrSuccess(
        `${entriesToSave.length} medicine ${
          entriesToSave.length === 1 ? "entry" : "entries"
        } saved successfully.`
      );

      setShowOcrModal(false);
      setOcrRecord(null);
      setOcrFile(null);
      setSelectedOcrEntries([]);
    } catch (err) {
      console.error("Medicine OCR save error:", err);

      setOcrError(
        err instanceof Error
          ? err.message
          : "Something went wrong while saving the medicine entries."
      );
    } finally {
      setIsSaving(false);
    }
  }

  const medicineRows = useMemo(() => {
    return [...records]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((record, index) => ({
        ...record,
        stockNumber: `MED-${String(index + 1).padStart(3, "0")}`,
        details: getMedicineDetails(record),
      }));
  }, [records]);

  const batchRows: BatchRow[] = medicineRows.flatMap((record) =>
    record.batches.map((batch) => ({
      ...batch,
      name: record.name,
      stockNumber: record.stockNumber,
      medicineId: record.id,
    }))
  );

  // TOTAL REMAINING STOCK ACROSS ALL MEDICINE BATCHES
  // REGISTERED MEDICINES
  // Count all dictionary medicines plus unique custom medicines.
  const dictionaryMedicineNames = new Set(
    MEDICINE_DICTIONARY.map((name) => name.trim().toLowerCase())
  );

  const registeredMedicineNames = new Set([
    ...dictionaryMedicineNames,
    ...medicineRows
      .map((record) => record.name.trim().toLowerCase())
      .filter((name) => name !== ""),
  ]);

  const registeredMedicinesCount = registeredMedicineNames.size;

  // IN STOCK
  // Count unique registered medicines with available stock.
  // Multiple batches of the same medicine count only once.
  const inStockMedicineNames = new Set(
    medicineRows
      .filter((record) => record.details.availableStock > 0)
      .map((record) => record.name.trim().toLowerCase())
      .filter((name) => name !== "")
  );

  const inStockMedicinesCount = inStockMedicineNames.size;

  const lowStockRecords = batchRows.filter((batch) => {
    const days = getDaysUntil(batch.expirationDate);

    return (
      batch.remaining > 0 &&
      batch.remaining <= LOW_STOCK_THRESHOLD &&
      (days === null || days >= 0)
    );
  });

  const expiringRecords = batchRows.filter((batch) => {
    const days = getDaysUntil(batch.expirationDate);

    return (
      batch.remaining > 0 &&
      days !== null &&
      days >= 0 &&
      days <= EXPIRY_WARNING_DAYS
    );
  });

  // STATUS FILTER OPTIONS
  // All expiry warning values are grouped under "Expires in".
  // The actual table badge labels remain unchanged.
  const statusOptions = Array.from(
    new Set(
      batchRows.map((batch) => {
        const label = getBatchStatus(batch).label;

        return label.startsWith("Expires in ")
          ? "Expires in"
          : label;
      })
    )
  );

  // SEARCH AND STATUS FILTER ARE APPLIED BEFORE SORTING
  const filteredRecords = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    const filtered = batchRows.filter((batch) => {
      const matchesSearch =
        !normalizedSearch ||
        batch.name.toLowerCase().includes(normalizedSearch);

      const batchStatus = getBatchStatus(batch).label;

      const matchesStatus =
        selectedStatus === "all" ||
        (selectedStatus === "Expires in"
          ? batchStatus.startsWith("Expires in ")
          : batchStatus === selectedStatus);

      return matchesSearch && matchesStatus;
    });

    if (!sortKey) return filtered;

    return [...filtered].sort((a, b) => {
      let comparison = 0;

      if (sortKey === "dateIn") {
        comparison = a.dateIn.localeCompare(b.dateIn);
      } else if (sortKey === "expirationDate") {
        comparison = a.expirationDate.localeCompare(b.expirationDate);
      } else {
        comparison = a[sortKey] - b[sortKey];
      }

      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [
    batchRows,
    search,
    selectedStatus,
    sortKey,
    sortDirection,
  ]);

  // PAGINATION VALUES
  const totalPages = Math.ceil(
    filteredRecords.length / ITEMS_PER_PAGE
  );

  const paginatedRecords = filteredRecords.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const startRecord =
    filteredRecords.length === 0
      ? 0
      : (currentPage - 1) * ITEMS_PER_PAGE + 1;

  const endRecord = Math.min(
    currentPage * ITEMS_PER_PAGE,
    filteredRecords.length
  );

  // EXPORT CURRENTLY FILTERED MEDICINE INVENTORY TO EXCEL
  // Exports all filtered records, not only the current page.
  function handleExportExcel() {
    const exportData = filteredRecords.map((batch) => ({
      "Stock ID": batch.stockNumber,
      Medicine: batch.name,
      "Date In": formatDate(batch.dateIn),
      "Expiration Date": formatDate(batch.expirationDate),
      "Total In": batch.totalIn,
      "Total Out": batch.totalOut,
      "On Hand": batch.remaining,
      Status: getBatchStatus(batch).label,
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);

    worksheet["!cols"] = [
      { wch: 14 },
      { wch: 25 },
      { wch: 15 },
      { wch: 18 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 20 },
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Medicine Inventory"
    );

    XLSX.writeFile(
      workbook,
      `Medicine_Inventory_${new Date().toISOString().slice(0, 10)}.xlsx`
    );

    setShowExportDropdown(false);
  }

  // EXPORT CURRENTLY FILTERED MEDICINE INVENTORY TO PDF
  // Exports all filtered records, not only the current page.
  function handleExportPDF() {
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const tableRows = filteredRecords.map((batch) => [
      batch.stockNumber,
      batch.name,
      formatDate(batch.dateIn),
      formatDate(batch.expirationDate),
      batch.totalIn,
      batch.totalOut,
      batch.remaining,
      getBatchStatus(batch).label,
    ]);

    doc.setFontSize(16);
    doc.text("Medicine Inventory", 14, 15);

    doc.setFontSize(9);
    doc.text(
      `Generated: ${new Date().toLocaleDateString()}`,
      14,
      22
    );

    autoTable(doc, {
      startY: 28,
      head: [[
        "Stock ID",
        "Medicine",
        "Date In",
        "Expiration Date",
        "Total In",
        "Total Out",
        "On Hand",
        "Status",
      ]],
      body: tableRows,
      theme: "grid",
      styles: {
        fontSize: 8,
        cellPadding: 3,
        halign: "center",
      },
      headStyles: {
        fontStyle: "bold",
        halign: "center",
      },
    });

    doc.save(
      `Medicine_Inventory_${new Date().toISOString().slice(0, 10)}.pdf`
    );

    setShowExportDropdown(false);
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((current) =>
        current === "asc" ? "desc" : "asc"
      );
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  function renderSortHeader(label: string, key: SortKey) {
    const isActive = sortKey === key;

    return (
      <button
        type="button"
        onClick={() => handleSort(key)}
        className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-center text-xs font-bold uppercase tracking-[0.06em] transition hover:text-[#1E4FD8] dark:hover:text-blue-400"
        aria-label={`Sort by ${label} ${
          isActive && sortDirection === "asc"
            ? "descending"
            : "ascending"
        }`}
      >
        {label}
        {isActive ? (
          sortDirection === "asc" ? (
            <ChevronUp size={14} />
          ) : (
            <ChevronDown size={14} />
          )
        ) : (
          <span className="text-[#94A3B8]">↕</span>
        )}
      </button>
    );
  }

  function resetForm() {
    setFormData({
      name: "",
      dateIn: "",
      expirationDate: "",
      totalIn: "",
    });

    setOtherMedicineName("");
  }

  async function handleAddRecord(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    const medicineName =
      formData.name === "Others"
        ? otherMedicineName.trim()
        : formData.name;

    if (!medicineName) {
      setError(
        formData.name === "Others"
          ? "Please enter the medicine name."
          : "Please select a medicine."
      );
      return;
    }

    const totalIn = Number(formData.totalIn);

    if (!Number.isSafeInteger(totalIn) || totalIn <= 0) {
      setError("Received quantity must be a positive whole number.");
      return;
    }

    if (
      !formData.dateIn ||
      !formData.expirationDate ||
      formData.expirationDate < formData.dateIn
    ) {
      setError("Please enter valid received and expiration dates.");
      return;
    }

    try {
      setIsSaving(true);
      setError("");

      const response = await fetch("/api/medicines", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: medicineName,
          isOtherMedicine: formData.name === "Others",
          dateIn: formData.dateIn,
          expirationDate: formData.expirationDate,
          totalIn,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to save medicine delivery."
        );
      }

      resetForm();
      setShowForm(false);

      await loadRecords();

      setSaveSuccess("Medicine record saved successfully.");
    } catch (err) {
      console.error("Save medicine delivery error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while saving the record."
      );
    } finally {
      setIsSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-3 text-[15px] text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC] dark:border-gray-700 dark:bg-gray-800 dark:text-white";

  const modalLabelClass =
    "mb-2 block text-sm font-medium text-[#475569] dark:text-gray-300";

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
        <div className="mx-auto max-w-7xl space-y-5">

          {/* MOBILE MENU */}
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            aria-label="Open sidebar"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E1E7EF] bg-white text-[#475569] shadow-sm transition hover:bg-[#F7F9FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 lg:hidden"
          >
            <Menu size={21} />
          </button>

          {/* PAGE HEADER */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-[28px] font-extrabold tracking-tight text-[#0F2F8F] dark:text-blue-400">
                Medicine
              </h1>

              <p className="mt-1 text-[15px] text-[#4A607D] dark:text-gray-400">
                Simple inventory of stock in, stock out and expiry dates.
              </p>
            </div>

            {/* SEARCH, EXPORT, AND ADD DROPDOWNS */}
            <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center lg:w-auto lg:justify-end">
              <div
                className="relative w-full sm:max-w-[280px] lg:w-[280px]"
                role="search"
                aria-label="Search medicine"
              >
                <label
                  htmlFor="medicine-search"
                  className="sr-only"
                >
                  Search medicine
                </label>

                <Search
                  size={17}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                />

                <input
                  id="medicine-search"
                  type="search"
                  autoComplete="off"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search medicine..."
                  className="h-11 w-full rounded-lg border border-[#C5D5E8] bg-white py-2 pl-9 pr-3 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-[3px] focus:ring-[#BBD3EC] dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                />
              </div>

              {/* EXPORT DROPDOWN */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={showExportDropdown}
                  disabled={filteredRecords.length === 0}
                  onClick={() =>
                    setShowExportDropdown((current) => !current)
                  }
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#C5D5E8] bg-white px-4 text-sm font-semibold text-[#1E4FD8] transition hover:bg-[#F7F9FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-blue-400 dark:hover:bg-gray-800 sm:w-auto"
                >
                  Export
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${
                      showExportDropdown ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showExportDropdown && (
                  <div
                    role="menu"
                    className="absolute right-0 z-40 mt-2 w-full min-w-[170px] overflow-hidden rounded-lg border border-[#E3EBF5] bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportExcel}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-[#334155] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <FileSpreadsheet
                        size={17}
                        className="text-[#1B6B3D] dark:text-green-400"
                      />
                      Export as Excel
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportPDF}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-[#334155] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <FileText
                        size={17}
                        className="text-[#B42318] dark:text-red-400"
                      />
                      Export as PDF
                    </button>
                  </div>
                )}
              </div>

              {/* ADD DROPDOWN */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={showAddDropdown}
                  onClick={() =>
                    setShowAddDropdown((current) => !current)
                  }
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 text-sm font-semibold text-white shadow-[0_2px_6px_rgba(30,79,216,0.28)] transition hover:bg-[#1741B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E4FD8] focus-visible:ring-offset-2 sm:w-auto"
                >
                  <Plus size={18} />
                  Add
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${
                      showAddDropdown ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showAddDropdown && (
                  <div
                    role="menu"
                    className="absolute right-0 z-40 mt-2 w-full min-w-[160px] overflow-hidden rounded-lg border border-[#E3EBF5] bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900 sm:w-44"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={openManualForm}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-[#334155] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <Plus
                        size={17}
                        className="text-[#1E4FD8] dark:text-blue-400"
                      />
                      Manual
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={openOcrForm}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-[#334155] transition hover:bg-[#F1F5F9] dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <ScanLine
                        size={17}
                        className="text-[#1E4FD8] dark:text-blue-400"
                      />
                      Scan
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ERROR MESSAGE */}
          {error && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#E8C4C0] bg-[#FDF3F2] p-4 text-sm text-[#7A1F16] dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
              <p>{error}</p>

              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
                className="shrink-0 rounded-md p-1 hover:bg-red-100 dark:hover:bg-red-950"
              >
                <X size={18} />
              </button>
            </div>
          )}

          {/* OCR SUCCESS MESSAGE */}
          {ocrSuccess && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#9FD9CC] bg-[#E4F5F1] p-4 text-sm text-[#0B4F4A] dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-300">
              <p>{ocrSuccess}</p>

              <button
                type="button"
                onClick={() => setOcrSuccess("")}
                aria-label="Dismiss success message"
                className="shrink-0 rounded-md p-1 hover:bg-teal-100 dark:hover:bg-teal-950"
              >
                <X size={18} />
              </button>
            </div>
          )}

          {/* SUMMARY CARDS */}
          <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 rounded-xl border border-[#E3EBF5] bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
              <p className="text-[13px] font-semibold text-[#475569] dark:text-gray-400">
                Registered Medicines
              </p>
              <p className="mt-2 text-[30px] font-extrabold leading-tight text-[#0F2F8F] dark:text-blue-400">
                {isLoading ? "—" : registeredMedicinesCount.toLocaleString()}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#B8E3CC] bg-[#F0FAF4] p-5 shadow-sm dark:border-green-900 dark:bg-green-950/20">
              <p className="text-[13px] font-semibold text-[#1B6B3D] dark:text-green-300">
                In Stock
              </p>
              <p className="mt-2 text-[30px] font-extrabold leading-tight text-[#1B6B3D] dark:text-green-400">
                {isLoading ? "—" : inStockMedicinesCount.toLocaleString()}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#E8C4C0] bg-[#FDF3F2] p-5 shadow-sm dark:border-red-900 dark:bg-red-950/20">
              <p className="text-[13px] font-semibold text-[#9F2A1F] dark:text-red-300">
                Low Stock
              </p>
              <p className="mt-2 text-[30px] font-extrabold leading-tight text-[#A1271B] dark:text-red-400">
                {isLoading ? "—" : lowStockRecords.length}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#F3E3A0] bg-[#FFFBEA] p-5 shadow-sm dark:border-amber-900 dark:bg-amber-950/20">
              <p className="text-[13px] font-semibold text-[#7A5200] dark:text-amber-300">
                Expiring in 30 days
              </p>
              <p className="mt-2 text-[30px] font-extrabold leading-tight text-[#7A5200] dark:text-amber-300">
                {isLoading ? "—" : expiringRecords.length}
              </p>
            </div>
          </section>

          {/* RESTOCK ALERT REMOVED */}

          {/* MEDICINE INVENTORY TABLE */}
          <section className="overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] border-collapse text-center text-sm">
                <thead>
                  <tr className="bg-[#F7F9FC] text-[#475569] dark:bg-gray-800/70 dark:text-gray-400">
                    {/* STOCK ID */}
                    <th className="whitespace-nowrap px-5 py-3.5 text-center">
                      <button
                        type="button"
                        disabled
                        className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-center text-xs font-bold uppercase tracking-[0.06em] text-inherit"
                      >
                        Stock ID
                      </button>
                    </th>

                    {/* MEDICINE */}
                    <th className="whitespace-nowrap px-2 py-3.5 text-center">
                      <button
                        type="button"
                        disabled
                        className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-center text-xs font-bold uppercase tracking-[0.06em] text-inherit"
                      >
                        Medicine
                      </button>
                    </th>

                    {/* DATE IN SORT */}
                    <th className="whitespace-nowrap px-2 py-3.5 text-center">
                      {renderSortHeader("Date In", "dateIn")}
                    </th>

                    {/* EXPIRATION DATE SORT */}
                    <th className="whitespace-nowrap px-2 py-3.5 text-center">
                      {renderSortHeader("Exp. Date", "expirationDate")}
                    </th>

                    {/* TOTAL IN SORT */}
                    <th className="whitespace-nowrap px-2 py-3.5 text-center">
                      {renderSortHeader("Total In", "totalIn")}
                    </th>

                    {/* TOTAL OUT SORT */}
                    <th className="whitespace-nowrap px-2 py-3.5 text-center">
                      {renderSortHeader("Total Out", "totalOut")}
                    </th>

                    {/* ON HAND SORT */}
                    <th className="whitespace-nowrap px-2 py-3.5 text-center">
                      {renderSortHeader("On Hand", "remaining")}
                    </th>

                    {/* STATUS FILTER */}
                    <th className="whitespace-nowrap px-5 py-3.5 text-center">
                      <div className="relative inline-flex items-center justify-center gap-1">
                        <button
                          type="button"
                          disabled
                          className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-center text-xs font-bold uppercase tracking-[0.06em] text-inherit"
                        >
                          Status
                        </button>

                        <ChevronDown
                          size={14}
                          className="shrink-0 text-[#475569] dark:text-gray-300"
                        />

                        <select
                          aria-label="Filter by status"
                          value={selectedStatus}
                          onChange={(e) => setSelectedStatus(e.target.value)}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        >
                          <option value="all">Status</option>
                          {statusOptions.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </div>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#EDF1F6] dark:divide-gray-800">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-6 py-16 text-center text-sm text-[#64748B] dark:text-gray-400"
                      >
                        Loading medicine inventory...
                      </td>
                    </tr>
                  ) : filteredRecords.length > 0 ? (
                    paginatedRecords.map((batch) => {
                      const status = getBatchStatus(batch);

                      return (
                        <tr
                          key={batch.id}
                          className="transition hover:bg-[#F7F9FC] dark:hover:bg-gray-800/50"
                        >
                          <td className="whitespace-nowrap px-5 py-3.5 text-sm text-[#475569] dark:text-gray-400">
                            {batch.stockNumber}
                          </td>

                          <td className="whitespace-nowrap px-2 py-3.5 text-sm font-bold text-[#0F172A] dark:text-white">
                            {batch.name}
                          </td>

                          <td className="whitespace-nowrap px-2 py-3.5 text-sm text-[#475569] dark:text-gray-300">
                            {formatDate(batch.dateIn)}
                          </td>

                          <td className="whitespace-nowrap px-2 py-3.5 text-sm text-[#475569] dark:text-gray-300">
                            {formatDate(batch.expirationDate)}
                          </td>

                          <td className="px-2 py-3.5 text-center text-sm text-[#475569] dark:text-gray-300">
                            {batch.totalIn}
                          </td>

                          <td className="px-2 py-3.5 text-center text-sm text-[#475569] dark:text-gray-300">
                            {batch.totalOut}
                          </td>

                          <td className="px-2 py-3.5 text-center text-sm font-extrabold text-[#0F172A] dark:text-white">
                            {batch.remaining}
                          </td>

                          <td className="whitespace-nowrap px-5 py-3.5">
                            <span
                              className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold ${status.className}`}
                            >
                              {status.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-6 py-16 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DCE9FA] text-[#1E4FD8] dark:bg-blue-950/50 dark:text-blue-400">
                          <Pill size={26} />
                        </div>

                        <h3 className="mt-4 text-sm font-bold text-[#0F172A] dark:text-white">
                          {search || selectedStatus !== "all"
                            ? "No matching medicine batches found"
                            : "No medicines yet"}
                        </h3>

                        <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                          {search || selectedStatus !== "all"
                            ? "Try changing your search or filters."
                            : "Add a medicine delivery to get started."}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* PAGINATION FOOTER */}
            {!isLoading && (
              <div className="flex flex-col gap-3 border-t border-[#EDF1F6] px-5 py-4 dark:border-gray-800 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[13px] text-[#64748B] dark:text-gray-400">
                  Showing {startRecord}–{endRecord} of{" "}
                  {filteredRecords.length} batches
                </p>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((page) => Math.max(1, page - 1))
                    }
                    disabled={currentPage === 1 || totalPages === 0}
                    className="rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    Previous
                  </button>

                  <span className="px-2 text-sm font-medium text-[#475569] dark:text-gray-300">
                    Page {totalPages === 0 ? 0 : currentPage} of {totalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((page) =>
                        Math.min(totalPages, page + 1)
                      )
                    }
                    disabled={currentPage >= totalPages}
                    className="rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* ADD MEDICINE MODAL */}
      {showForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-lg rounded-xl border border-[#E3EBF5] bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-[#E3EBF5] p-5 dark:border-gray-800">
              <div>
                <h2 className="text-lg font-bold text-[#0F2F8F] dark:text-blue-400">
                  Add medicine
                </h2>
                <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                  Record a new medicine delivery.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close form"
                className="rounded-lg p-2 text-[#64748B] transition hover:bg-[#F1F5F9] dark:hover:bg-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddRecord} className="space-y-4 p-5">
              <div>
                <label className={modalLabelClass}>
                  Name of Medicine
                </label>

                <select
                  required
                  value={formData.name}
                  onChange={(e) => {
                    setFormData({
                      ...formData,
                      name: e.target.value,
                    });

                    setOtherMedicineName("");
                  }}
                  className={inputClass}
                >
                  <option value="">Select medicine</option>
                  {[...MEDICINE_DICTIONARY]
                    .sort((a, b) => a.localeCompare(b))
                    .map((medicine) => (
                      <option key={medicine} value={medicine}>
                        {medicine}
                      </option>
                    ))}
                  <option value="Others">Others</option>
                </select>
              </div>

              {formData.name === "Others" && (
                <div className="mt-3">
                  <label className={modalLabelClass}>
                    Other Medicine Name
                  </label>
                  <input
                    required
                    type="text"
                    value={otherMedicineName}
                    onChange={(e) =>
                      setOtherMedicineName(e.target.value)
                    }
                    placeholder="Enter medicine name"
                    className={inputClass}
                  />
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={modalLabelClass}>Date In</label>
                  <div className="relative">
                    <CalendarDays
                      size={17}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                    />
                    <input
                      required
                      type="date"
                      value={formData.dateIn}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          dateIn: e.target.value,
                        })
                      }
                      className={`${inputClass} pl-10`}
                    />
                  </div>
                </div>

                <div>
                  <label className={modalLabelClass}>
                    Expiration Date
                  </label>
                  <div className="relative">
                    <CalendarDays
                      size={17}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                    />
                    <input
                      required
                      type="date"
                      min={formData.dateIn || undefined}
                      value={formData.expirationDate}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          expirationDate: e.target.value,
                        })
                      }
                      className={`${inputClass} pl-10`}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className={modalLabelClass}>Total In</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={formData.totalIn}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      totalIn: e.target.value,
                    })
                  }
                  placeholder="Enter quantity received"
                  className={inputClass}
                />
                <p className="mt-2 text-xs text-[#64748B] dark:text-gray-400">
                  Total Out will be calculated automatically when medicine is dispensed.
                </p>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-[#E3EBF5] pt-5 dark:border-gray-800 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  disabled={isSaving}
                  className="rounded-lg border border-[#C5D5E8] px-5 py-3 text-sm font-semibold text-[#0F2F8F] transition hover:bg-[#F7F9FC] disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1741B8] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Plus size={18} />
                  {isSaving ? "Saving..." : "Save Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MEDICINE OCR MODAL */}
      {showOcrModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-2xl rounded-xl border border-[#E3EBF5] bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-[#E3EBF5] p-5 dark:border-gray-800">
              <div>
                <h2 className="text-lg font-bold text-[#0F2F8F] dark:text-blue-400">
                  Scan Medicine Log
                </h2>
                <p className="mt-1 text-sm text-[#64748B] dark:text-gray-400">
                  Upload a Medicine Log image to extract its entries.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowOcrModal(false);
                  setOcrError("");
                }}
                aria-label="Close OCR modal"
                className="rounded-lg p-2 text-[#64748B] transition hover:bg-[#F1F5F9] dark:hover:bg-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {ocrRecord && (
                <div className="rounded-xl border border-[#C5D5E8] bg-[#DCE9FA] p-4 dark:border-blue-900 dark:bg-blue-950/30">
                  <h3 className="font-semibold text-[#0F2F8F] dark:text-blue-300">
                    OCR Results
                  </h3>
                  <p className="mt-1 text-sm text-[#0F2F8F] dark:text-blue-400">
                    {ocrRecord.entries.length} medicine entries detected.
                    Review the extracted information before saving.
                  </p>
                </div>
              )}

              {ocrRecord && (
                <div className="space-y-4">
                  {ocrRecord.entries.map((entry, index) => {
                    const confidenceFields = [
                      { key: "name_of_medicine", label: "Medicine Name" },
                      { key: "date_in", label: "Date In" },
                      { key: "expiration_date", label: "Expiration Date" },
                      { key: "total_in", label: "Total In" },
                      { key: "total_out", label: "Total Out" },
                    ] as const;

                    return (
                      <div
                        key={index}
                        className="rounded-xl border border-[#E3EBF5] p-4 dark:border-gray-700"
                      >
                        <div className="mb-4 flex items-center justify-between">
                          <label className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-white">
                            <input
                              type="checkbox"
                              checked={selectedOcrEntries.includes(index)}
                              onChange={() => toggleOcrEntry(index)}
                              className="h-4 w-4 rounded border-[#CBD5E1] text-[#1E4FD8] focus:ring-[#1E4FD8]"
                            />
                            Entry {index + 1}
                          </label>

                          <span className="text-xs text-[#64748B] dark:text-gray-400">
                            Select to save
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div className="sm:col-span-2">
                            <label className={modalLabelClass}>
                              Medicine Name
                            </label>

                            <select
                              value={
                                MEDICINE_DICTIONARY.includes(entry.name_of_medicine)
                                  ? entry.name_of_medicine
                                  : ""
                              }
                              onChange={(e) =>
                                updateOcrEntry(
                                  index,
                                  "name_of_medicine",
                                  e.target.value
                                )
                              }
                              className={inputClass}
                            >
                              <option value="" disabled>
                                Select the correct medicine
                              </option>

                              {MEDICINE_DICTIONARY.map((medicine) => (
                                <option key={medicine} value={medicine}>
                                  {medicine}
                                </option>
                              ))}
                            </select>

                            {!MEDICINE_DICTIONARY.includes(entry.name_of_medicine) && (
                              <p className="mt-1 text-xs font-medium text-[#B42318] dark:text-red-400">
                                Please select a valid medicine from the approved list.
                              </p>
                            )}
                          </div>

                          <div>
                            <label className={modalLabelClass}>Date In</label>
                            <input
                              type="text"
                              placeholder="MM/DD/YYYY"
                              value={entry.date_in}
                              onChange={(e) =>
                                updateOcrEntry(index, "date_in", e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className={modalLabelClass}>
                              Expiration Date
                            </label>
                            <input
                              type="text"
                              placeholder="MM/DD/YYYY"
                              value={entry.expiration_date}
                              onChange={(e) =>
                                updateOcrEntry(
                                  index,
                                  "expiration_date",
                                  e.target.value
                                )
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className={modalLabelClass}>Total In</label>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={entry.total_in}
                              onChange={(e) =>
                                updateOcrEntry(index, "total_in", e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className={modalLabelClass}>
                              Total Out (Reference Only)
                            </label>
                            <input
                              type="text"
                              value={entry.total_out}
                              readOnly
                              className="w-full rounded-lg border border-[#E1E7EF] bg-[#F1F5F9] px-3 py-3 text-[15px] text-[#64748B] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
                            />
                          </div>
                        </div>

                        <div className="mt-4 border-t border-[#EDF1F6] pt-3 dark:border-gray-700">
                          <p className="mb-2 text-xs font-semibold text-[#475569] dark:text-gray-400">
                            OCR Field Confidence
                          </p>

                          <div className="flex flex-wrap gap-2">
                            {confidenceFields.map((field) => {
                              const confidence =
                                ocrRecord.field_confidence[index]?.[field.key];

                              if (!confidence) return null;

                              const percentage =
                                Math.round(confidence.confidence);

                              return (
                                <span
                                  key={field.key}
                                  className={`rounded-full px-2 py-1 text-xs font-semibold ${
                                    confidence.status === "HIGH"
                                      ? "bg-[#DDF3E6] text-[#1B6B3D] dark:bg-green-950 dark:text-green-300"
                                      : confidence.status === "MODERATE"
                                      ? "bg-[#FEF3C7] text-[#7A5200] dark:bg-yellow-950 dark:text-yellow-300"
                                      : "bg-[#FDE1DE] text-[#A1271B] dark:bg-red-950 dark:text-red-300"
                                  }`}
                                >
                                  {field.label}: {percentage}%
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {ocrError && (
                <div className="rounded-xl border border-[#E8C4C0] bg-[#FDF3F2] p-3 text-sm text-[#7A1F16] dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                  {ocrError}
                </div>
              )}

              <div>
                <label className={`${modalLabelClass} font-semibold`}>
                  Medicine Log Image
                </label>

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={isOcrProcessing}
                  onChange={(e) => {
                    setOcrFile(e.target.files?.[0] || null);
                    setOcrRecord(null);
                    setSelectedOcrEntries([]);
                    setOcrError("");
                  }}
                  className="block w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#475569] file:mr-4 file:rounded-lg file:border-0 file:bg-[#DCE9FA] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-[#1E4FD8] hover:file:bg-[#C5D5E8] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:file:bg-blue-950 dark:file:text-blue-300"
                />

                <p className="mt-2 text-xs text-[#64748B] dark:text-gray-400">
                  Supported formats: JPG, PNG, and WEBP.
                </p>
              </div>

              {ocrFile && (
                <p className="text-sm text-[#475569] dark:text-gray-400">
                  Selected file: <strong>{ocrFile.name}</strong>
                </p>
              )}

              <button
                type="button"
                onClick={handleOcrScan}
                disabled={!ocrFile || isOcrProcessing}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E4FD8] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1741B8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ScanLine size={18} />
                {isOcrProcessing ? "Processing image..." : "Process OCR"}
              </button>

              {isOcrProcessing && (
                <p className="text-center text-sm text-[#64748B] dark:text-gray-400">
                  Please wait while PaddleOCR processes the Medicine Log.
                </p>
              )}

              {ocrRecord && (
                <div className="border-t border-[#E3EBF5] pt-4 dark:border-gray-700">
                  <button
                    type="button"
                    onClick={handleSaveOcrEntries}
                    disabled={selectedOcrEntries.length === 0 || isSaving}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1B6B3D] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#155A32] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSaving
                      ? "Saving entries..."
                      : `Save Selected Entries (${selectedOcrEntries.length})`}
                  </button>

                  <p className="mt-2 text-center text-xs text-[#64748B] dark:text-gray-400">
                    Only selected entries will be saved. Total Out will not be saved.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS POPUP */}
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
