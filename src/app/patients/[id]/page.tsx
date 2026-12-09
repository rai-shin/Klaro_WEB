
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import Sidebar from "@/components/Sidebar";
import OCRWorkflow from "@/components/OCRWorkflow";

import { MEDICINE_DICTIONARY } from "@/lib/medicine-dictionary";
import { createPortal } from "react-dom";

type VisitationLog = {
  id: number;
  visitDate: string;
  timeIn: string;
  courseYearBlock: string | null;
  complaint: string | null;
  signature: string | null;
  medicineGiven: string | null;
  quantity: string | null;
  adviserInformed: string;
  guardianInformed: string;
  finalEvaluation: string | null;
  timeOut: string | null;
  nod: string | null;
};

type StructuredValue =
  | string
  | number
  | boolean
  | null
  | StructuredValue[]
  | { [key: string]: StructuredValue };

type StructuredRecord = {
  part_1: { [key: string]: StructuredValue };
  part_2: { [key: string]: StructuredValue };
};

type OCRResult = {
  id: number;
  originalText: string;
  correctedText: string;
  structuredRecord: StructuredRecord | null;
  confidence: number | null;
  status: string;
  processingMethod: string | null;
  correctedAt: string | null;
  createdAt: string;
};

type Document = {
  id: number;
  fileName: string;
  fileType: string;
  fileSize: number | null;
  filePath: string | null;
  documentType: string | null;
  processingMethod: string | null;
  createdAt: string;
  isArchived: boolean;
  ocrResult: OCRResult | null;
};

type Patient = {
  id: number;
  firstName: string;
  middleName: string | null;
  lastName: string;
  dateOfBirth: string | null;
  age: number | null;
  sex: string | null;
  grade: string | null;
  section: string | null;
  contactNumber: string | null;
  address: string | null;
  program: string | null;
  visitationLogs: VisitationLog[];
  documents: Document[];
};

type PatientForm = {
  firstName: string;
  middleName: string;
  lastName: string;
  dateOfBirth: string;
  age: string;
  sex: string;
  program: string;
  grade: string;
  section: string;
  contactNumber: string;
  address: string;
};

type Tab = "health" | "clinic" | "visitation";

const tabs: { id: Tab; label: string }[] = [
  { id: "health", label: "Health record & OCR" },
  { id: "clinic", label: "Clinic records" },
  { id: "visitation", label: "Visitation log" },
];

function capitalizeWords(value: string | null | undefined): string {
  if (!value || !value.trim()) return "—";

  return value
    .trim()
    .toLowerCase()
    .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

function getPatientForm(patient: Patient): PatientForm {
  return {
    firstName: patient.firstName || "",
    middleName: patient.middleName || "",
    lastName: patient.lastName || "",
    dateOfBirth: patient.dateOfBirth
      ? patient.dateOfBirth.slice(0, 10)
      : "",
    age: patient.age !== null ? String(patient.age) : "",
    sex: patient.sex || "",
    program: patient.program || "",
    grade: patient.grade || "",
    section: patient.section || "",
    contactNumber: patient.contactNumber || "",
    address: patient.address || "",
  };
}

export default function PatientDetailPage() {
  const params = useParams();
  const patientId = params.id;

  const [patient, setPatient] = useState<Patient | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedDocument, setSelectedDocument] =
    useState<Document | null>(null);

  const [activeTab, setActiveTab] = useState<Tab>("health");
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<PatientForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [pendingArchiveDocument, setPendingArchiveDocument] =
    useState<Document | null>(null);
  const [archivingDocumentId, setArchivingDocumentId] =
    useState<number | null>(null);
  const [documentError, setDocumentError] = useState("");

  // Automatically close the success popup after one second.
  useEffect(() => {
    if (!saveSuccess) return;

    const timeoutId = window.setTimeout(() => {
      setSaveSuccess("");
    }, 1000);

    return () => window.clearTimeout(timeoutId);
  }, [saveSuccess]);

  useEffect(() => {
    if (!patientId) return;

    async function fetchPatient() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(`/api/patients/${patientId}`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Failed to load patient.");
        }

        setPatient(data);
      } catch (fetchError) {
        console.error(fetchError);

        setError(
          fetchError instanceof Error
            ? fetchError.message
            : "Failed to load patient."
        );
      } finally {
        setLoading(false);
      }
    }

    fetchPatient();
  }, [patientId]);

  function startEditing() {
    if (!patient) return;

    setForm(getPatientForm(patient));
    setSaveError("");
    setSaveSuccess("");
    setIsEditing(true);
  }

  function updateField(field: keyof PatientForm, value: string) {
    setForm((current) =>
      current ? { ...current, [field]: value } : current
    );
  }

  async function savePatientChanges() {
    if (!patient || !form) return;

    if (!form.firstName.trim() || !form.lastName.trim()) {
      setSaveError("First name and last name are required.");
      return;
    }

    if (
      form.age.trim() &&
      (!Number.isInteger(Number(form.age)) || Number(form.age) < 0)
    ) {
      setSaveError("Please enter a valid age.");
      return;
    }

    try {
      setSaving(true);
      setSaveError("");
      setSaveSuccess("");

      const response = await fetch(`/api/patients/${patient.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          middleName: form.middleName.trim() || null,
          lastName: form.lastName.trim(),
          dateOfBirth: form.dateOfBirth || null,
          age: form.age.trim() ? Number(form.age) : null,
          sex: form.sex.trim() || null,
          program: form.program.trim() || null,
          grade: form.grade.trim() || null,
          section: form.section.trim() || null,
          contactNumber: form.contactNumber.trim() || null,
          address: form.address.trim() || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to update patient.");
      }

      setPatient((current) =>
        current
          ? {
              ...current,
              ...data.patient,
            }
          : current
      );

      setForm(getPatientForm(data.patient));
      setIsEditing(false);
      setSaveSuccess("Patient information updated successfully.");
    } catch (saveError) {
      console.error(saveError);

      setSaveError(
        saveError instanceof Error
          ? saveError.message
          : "Failed to update patient information."
      );
    } finally {
      setSaving(false);
    }
  }

  async function archiveDocument(document: Document) {
    if (!patient) return;

    try {
      setArchivingDocumentId(document.id);
      setDocumentError("");

      const response = await fetch(`/api/documents/${document.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          isArchived: true,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to archive document.");
      }

      setPatient((current) =>
        current
          ? {
              ...current,
              documents: current.documents.filter(
                (item) => item.id !== document.id
              ),
            }
          : current
      );

      if (selectedDocument?.id === document.id) {
        setSelectedDocument(null);
      }

      setSaveSuccess("Document archived successfully.");
    } catch (archiveError) {
      console.error(archiveError);

      setDocumentError(
        archiveError instanceof Error
          ? archiveError.message
          : "Failed to archive document."
      );
    } finally {
      setArchivingDocumentId(null);
    }
  }

  // Centered loading box while patient information is being fetched.
  if (loading) {
    return (
      <PageShell
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      >
        <div className="flex min-h-[75vh] items-center justify-center pt-20">
          <div className="flex w-full max-w-md flex-col items-center justify-center rounded-xl border border-[#E1E7EF] bg-white px-6 py-12 text-center shadow-sm">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#DCE9FA] border-t-[#1E4FD8]" />

            <p className="mt-4 text-sm font-semibold text-[#0F2F8F]">
              Loading patient information...
            </p>

            <p className="mt-1 text-xs text-[#64748B]">
              Please wait while the patient record is being retrieved.
            </p>
          </div>
        </div>
      </PageShell>
    );
  }

  if (error || !patient) {
    return (
      <PageShell
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      >
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          {error || "Patient not found."}
        </div>
        <Link
          href="/patients"
          className="mt-4 inline-flex rounded-lg bg-[#1E4FD8] px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          Back to Patient List
        </Link>
      </PageShell>
    );
  }

  const fullName = [
    capitalizeWords(patient.firstName),
    patient.middleName
      ? capitalizeWords(patient.middleName)
      : "",
    capitalizeWords(patient.lastName),
  ]
    .filter((name) => name && name !== "—")
    .join(" ");

  const profileName = [
    capitalizeWords(patient.firstName),
    capitalizeWords(patient.lastName),
  ]
    .filter((name) => name && name !== "—")
    .join(" ");

  const activeDocuments = (patient.documents || []).filter(
    (document) => !document.isArchived
  );

  return (
    <div className="min-h-screen bg-[#F7F9FC]">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="min-h-screen min-w-0 transition-[margin] duration-300 lg:ml-[76px]">
        <div className="px-4 py-5 sm:px-6 sm:py-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            {/* BREADCRUMB */}
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <Link
                href="/patients"
                className="font-medium text-[#64748B] hover:text-[#1E4FD8]"
              >
                Patient List
              </Link>
              <span className="text-[#94A3B8]">/</span>
              <span className="text-[#0F172A]">{fullName}</span>
            </div>

            {/* PATIENT PROFILE TITLE */}
            <div className="mb-3">
              <h1 className="text-2xl font-bold text-[#0F2F8F] sm:text-3xl">
                {profileName}&apos;s Profile
              </h1>
            </div>

            {/* PATIENT INFORMATION */}
            <section className="mb-2 rounded-xl border border-[#E1E7EF] bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h1 className="text-xl font-bold text-gray-800 sm:text-2xl">
                    Patient Information
                  </h1>
                  <p className="mt-0 text-sm text-gray-500">
                    Personal and student information.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={
                      isEditing ? savePatientChanges : startEditing
                    }
                    disabled={saving}
                    className="rounded-lg bg-[#1E4FD8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving
                      ? "Saving..."
                      : isEditing
                        ? "Save Changes"
                        : "Edit"}
                  </button>
                </div>
              </div>

              {saveError && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {saveError}
                </div>
              )}

              {isEditing && form ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <FormField
                    label="First Name"
                    value={form.firstName}
                    onChange={(value) => updateField("firstName", value)}
                    required
                  />
                  <FormField
                    label="Middle Name"
                    value={form.middleName}
                    onChange={(value) => updateField("middleName", value)}
                  />
                  <FormField
                    label="Last Name"
                    value={form.lastName}
                    onChange={(value) => updateField("lastName", value)}
                    required
                  />
                  <FormField
                    label="Date of Birth"
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(value) => updateField("dateOfBirth", value)}
                  />
                  <FormField
                    label="Age"
                    type="number"
                    value={form.age}
                    onChange={(value) => updateField("age", value)}
                  />
                  <FormField
                    label="Program"
                    value={form.program}
                    onChange={(value) => updateField("program", value)}
                  />
                  <FormField
                    label="Year Level"
                    value={form.grade}
                    onChange={(value) => updateField("grade", value)}
                  />
                  <FormField
                    label="Section"
                    value={form.section}
                    onChange={(value) => updateField("section", value)}
                  />
                  <FormField
                    label="Gender"
                    value={form.sex}
                    onChange={(value) => updateField("sex", value)}
                  />
                  <FormField
                    label="Contact Number"
                    value={form.contactNumber}
                    onChange={(value) => updateField("contactNumber", value)}
                  />
                  <FormField
                    label="Address"
                    value={form.address}
                    onChange={(value) => updateField("address", value)}
                    wide
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
                  <Info
                    label="Full Name"
                    value={fullName}
                    variant="documentInput"
                  />
                  <Info
                    label="Program"
                    value={capitalizeWords(patient.program)}
                    variant="documentInput"
                  />
                  <Info
                    label="Year Level"
                    value={capitalizeWords(patient.grade)}
                    variant="documentInput"
                  />
                  <Info
                    label="Section"
                    value={capitalizeWords(patient.section)}
                    variant="documentInput"
                  />
                  <Info
                    label="Gender"
                    value={capitalizeWords(patient.sex)}
                    variant="documentInput"
                  />
                  <Info
                    label="Age"
                    value={patient.age !== null ? String(patient.age) : "—"}
                    variant="documentInput"
                  />
                  <Info
                    label="Date of Birth"
                    value={
                      patient.dateOfBirth
                        ? new Date(
                            `${patient.dateOfBirth.slice(0, 10)}T00:00:00`
                          ).toLocaleDateString()
                        : "—"
                    }
                    variant="documentInput"
                  />
                  <Info
                    label="Contact Number"
                    value={patient.contactNumber || "—"}
                    variant="documentInput"
                  />
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Info
                      label="Address"
                      value={capitalizeWords(patient.address)}
                      variant="documentInput"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* TABS */}
            <section className="overflow-hidden rounded-xl border border-[#E1E7EF] bg-white shadow-sm">
              <div className="overflow-x-auto border-b border-[#E1E7EF]">
                <div className="flex min-w-max gap-6 px-5 sm:px-6">
                  {tabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`border-b-2 py-4 text-sm font-semibold transition ${
                        activeTab === tab.id
                          ? "border-[#1E4FD8] text-[#1E4FD8]"
                          : "border-transparent text-[#64748B] hover:text-[#0F2F8F]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5 sm:p-6">
                {activeTab === "health" && (
                  <OCRWorkflow patientId={patient.id} embedded />
                )}

                {activeTab === "clinic" && (
                  <ClinicRecordsTab
                    documents={activeDocuments}
                    onSelectDocument={setSelectedDocument}
                    onArchiveDocument={(document) =>
                      setPendingArchiveDocument(document)
                    }
                    archivingDocumentId={archivingDocumentId}
                    error={documentError}
                  />
                )}

                {activeTab === "visitation" && (
                  <VisitationTab records={patient.visitationLogs || []} />
                )}
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* ARCHIVE CONFIRMATION POPUP */}
      {pendingArchiveDocument && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-confirmation-title"
            className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl"
          >
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
              <svg
                className="h-7 w-7 text-red-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="4" rx="1" />
                <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
              </svg>
            </div>

            <h2
              id="archive-confirmation-title"
              className="text-lg font-bold text-gray-800"
            >
              Archive document?
            </h2>

            <p className="mt-2 text-sm text-gray-500">
              Are you sure you want to archive{" "}
              <span className="font-semibold text-gray-700">
                {pendingArchiveDocument.fileName}
              </span>
              ? You can restore it later from Settings → History.
            </p>

            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setPendingArchiveDocument(null)}
                disabled={archivingDocumentId === pendingArchiveDocument.id}
                className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const documentToArchive = pendingArchiveDocument;
                  setPendingArchiveDocument(null);
                  void archiveDocument(documentToArchive);
                }}
                disabled={archivingDocumentId === pendingArchiveDocument.id}
                className="rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Yes, archive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS POPUP */}
      {saveSuccess && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
              <svg
                className="h-7 w-7 text-green-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.5"
                  d="M5 12.5 9.5 17 19 7.5"
                />
              </svg>
            </div>

            <h2 className="text-lg font-bold text-gray-800">
              Success!
            </h2>

            <p className="mt-2 text-sm text-gray-500">
              {saveSuccess}
            </p>
          </div>
        </div>
      )}

      {/* OCR MODAL */}
      {selectedDocument && (
        <OCRModal
          document={selectedDocument}
          onClose={() => setSelectedDocument(null)}
        />
      )}
    </div>
  );
}

function PageShell({
  children,
  sidebarOpen,
  setSidebarOpen,
}: {
  children: React.ReactNode;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}) {
  return (
    <div className="min-h-screen bg-[#F7F9FC]">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="min-h-screen min-w-0 transition-[margin] duration-300 lg:ml-[76px]">
        <div className="px-4 py-5 sm:px-6 sm:py-6 lg:p-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </div>
      </main>
    </div>
  );
}

function FormField({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  wide?: boolean;
}) {
  return (
    <label
      className={`block min-w-0 ${
        wide ? "sm:col-span-2 lg:col-span-3" : ""
      }`}
    >
      <span className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>

      <input
        type={type}
        value={value}
        required={required}
        min={type === "number" ? "0" : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
      />
    </label>
  );
}

function Info({
  label,
  value,
  variant = "default",
}: {
  label: string;
  value: string;
  variant?: "default" | "documentInput";
}) {
  if (variant === "documentInput") {
    return (
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-700">{label}</p>
        <p className="mt-1 break-words text-sm text-gray-900">{value}</p>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#64748B]">
        {label}
      </p>
      <p className="mt-1 break-words text-[15px] font-normal leading-6 text-[#0F172A]">
        {value}
      </p>
    </div>
  );
}

function ClinicRecordsTab({
  documents,
  onSelectDocument,
  onArchiveDocument,
  archivingDocumentId,
  error,
}: {
  documents: Document[];
  onSelectDocument: (document: Document) => void;
  onArchiveDocument: (document: Document) => void;
  archivingDocumentId: number | null;
  error: string;
}) {
  const ITEMS_PER_PAGE = 5;
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.max(
    1,
    Math.ceil(documents.length / ITEMS_PER_PAGE)
  );

  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;

  const paginatedDocuments = documents.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-800 sm:text-2xl">
          Clinic Records
        </h1>
        <p className="mt-0 text-sm text-gray-500">
          Uploaded records for this patient.
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {documents.length === 0 ? (
        <EmptyState
          title="No clinic records yet."
          description="Uploaded records for this patient will appear here."
        />
      ) : (
        <>
          <div className="divide-y divide-[#E1E7EF]">
            {paginatedDocuments.map((document) => (
              <div
                key={document.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectDocument(document)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;

                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectDocument(document);
                  }
                }}
                className="flex cursor-pointer flex-col gap-3 py-4 transition hover:bg-[#F8FAFD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E4FD8] first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E8F0F9] text-[#1E4FD8]">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M7 3.75h7l5 5v11.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M14 3.75v5h5M9 13h6M9 16.5h6"
                      />
                    </svg>
                  </div>

                  <div className="min-w-0">
                    <p className="break-all text-sm font-medium text-gray-900">
                      {document.fileName}
                    </p>

                    <p className="mt-1 text-sm text-gray-500">
                      Uploaded{" "}
                      {new Date(document.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 pl-[52px] sm:pl-0">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onArchiveDocument(document);
                    }}
                    disabled={archivingDocumentId === document.id}
                    aria-label={
                      archivingDocumentId === document.id
                        ? "Archiving document"
                        : "Archive document"
                    }
                    title={
                      archivingDocumentId === document.id
                        ? "Archiving..."
                        : "Archive"
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="4" width="18" height="4" rx="1" />
                      <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-5 flex flex-col gap-3 border-t border-[#E1E7EF] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-gray-500">
                Showing {startIndex + 1}–
                {Math.min(startIndex + ITEMS_PER_PAGE, documents.length)} of{" "}
                {documents.length} records
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) => Math.max(1, page - 1))
                  }
                  disabled={safeCurrentPage === 1}
                  className="rounded-lg border border-[#E1E7EF] px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F7F9FC] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="px-2 text-sm font-medium text-gray-700">
                  Page {safeCurrentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) =>
                      Math.min(totalPages, page + 1)
                    )
                  }
                  disabled={safeCurrentPage === totalPages}
                  className="rounded-lg border border-[#E1E7EF] px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F7F9FC] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function VisitationTab({
  records,
}: {
  records: VisitationLog[];
}) {
  const ITEMS_PER_PAGE = 5;

  type FilterType = "complaint" | "medicine" | "nurse";

  const [currentPage, setCurrentPage] = useState(1);
  const [dateSort, setDateSort] = useState<"asc" | "desc">("desc");

  const [complaintFilter, setComplaintFilter] = useState("");
  const [medicineFilter, setMedicineFilter] = useState("");
  const [nurseFilter, setNurseFilter] = useState("");

  const [openFilter, setOpenFilter] = useState<FilterType | null>(null);
  const [filterPosition, setFilterPosition] = useState({
    top: 0,
    left: 0,
  });

  const filterButtonRefs = useRef<
    Record<FilterType, HTMLButtonElement | null>
  >({
    complaint: null,
    medicine: null,
    nurse: null,
  });

  function toggleFilter(filter: FilterType) {
    if (openFilter === filter) {
      setOpenFilter(null);
      return;
    }

    setOpenFilter(filter);
  }

  const filteredRecords = records
    .filter((record) => {
      const complaintMatches =
        !complaintFilter.trim() ||
        (record.complaint || "")
          .toLowerCase()
          .includes(complaintFilter.trim().toLowerCase());

      const medicineMatches =
        !medicineFilter ||
        (record.medicineGiven || "").trim().toLowerCase() ===
          medicineFilter.trim().toLowerCase();

      const nurseMatches =
        !nurseFilter.trim() ||
        (record.nod || "")
          .toLowerCase()
          .includes(nurseFilter.trim().toLowerCase());

      return complaintMatches && medicineMatches && nurseMatches;
    })
    .sort((a, b) => {
      const dateA = a.visitDate
        ? new Date(`${a.visitDate.slice(0, 10)}T00:00:00`).getTime()
        : 0;

      const dateB = b.visitDate
        ? new Date(`${b.visitDate.slice(0, 10)}T00:00:00`).getTime()
        : 0;

      return dateSort === "asc"
        ? dateA - dateB
        : dateB - dateA;
    });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRecords.length / ITEMS_PER_PAGE)
  );

  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;

  const paginatedRecords = filteredRecords.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [complaintFilter, medicineFilter, nurseFilter, dateSort]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useLayoutEffect(() => {
    if (!openFilter) return;

    const updateFilterPosition = () => {
      const button = filterButtonRefs.current[openFilter];

      if (!button || !button.isConnected) return;

      const rect = button.getBoundingClientRect();
      const popupWidth = 256;

      setFilterPosition({
        top: rect.bottom + 8,
        left: Math.max(
          8,
          Math.min(rect.left, window.innerWidth - popupWidth - 8)
        ),
      });
    };

    updateFilterPosition();

    window.addEventListener("scroll", updateFilterPosition, true);
    window.addEventListener("resize", updateFilterPosition);

    const observer = new ResizeObserver(updateFilterPosition);

    const button = filterButtonRefs.current[openFilter];

    if (button) {
      observer.observe(button);
    }

    return () => {
      window.removeEventListener("scroll", updateFilterPosition, true);
      window.removeEventListener("resize", updateFilterPosition);
      observer.disconnect();
    };
  }, [
    openFilter,
    complaintFilter,
    medicineFilter,
    nurseFilter,
    currentPage,
    filteredRecords.length,
  ]);

  function FilterIcon({ active }: { active: boolean }) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={`h-4 w-4 ${
          active ? "text-[#1E4FD8]" : "text-gray-500"
        }`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 6h16M7 12h10m-7 6h4"
        />
      </svg>
    );
  }

  const filterPopup =
    openFilter && typeof document !== "undefined"
      ? createPortal(
          <div
            style={{
              position: "fixed",
              top: filterPosition.top,
              left: filterPosition.left,
              width: 256,
              zIndex: 9999,
            }}
            className="rounded-xl border border-[#E1E7EF] bg-white p-4 shadow-xl"
          >
            {openFilter === "complaint" && (
              <>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Filter by complaint
                </label>

                <input
                  type="text"
                  autoFocus
                  value={complaintFilter}
                  onChange={(event) => {
                    setComplaintFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search complaint..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setComplaintFilter("");
                      setCurrentPage(1);
                    }}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-gray-500 hover:bg-[#F7F9FC]"
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    onClick={() => setOpenFilter(null)}
                    className="rounded-lg bg-[#1E4FD8] px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Done
                  </button>
                </div>
              </>
            )}

            {openFilter === "medicine" && (
              <>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Filter by medicine
                </label>

                <select
                  value={medicineFilter}
                  onChange={(event) => {
                    setMedicineFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">All medicines</option>

                  {MEDICINE_DICTIONARY.map((medicine) => (
                    <option key={medicine} value={medicine}>
                      {medicine}
                    </option>
                  ))}
                </select>

                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMedicineFilter("");
                      setCurrentPage(1);
                    }}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-gray-500 hover:bg-[#F7F9FC]"
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    onClick={() => setOpenFilter(null)}
                    className="rounded-lg bg-[#1E4FD8] px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Done
                  </button>
                </div>
              </>
            )}

            {openFilter === "nurse" && (
              <>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Filter by nurse
                </label>

                <input
                  type="text"
                  autoFocus
                  value={nurseFilter}
                  onChange={(event) => {
                    setNurseFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search nurse..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNurseFilter("");
                      setCurrentPage(1);
                    }}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-gray-500 hover:bg-[#F7F9FC]"
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    onClick={() => setOpenFilter(null)}
                    className="rounded-lg bg-[#1E4FD8] px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-800 sm:text-2xl">
          Visitation Log
        </h1>

        <p className="mt-0 text-sm text-gray-500">
          Records entered through the Visitation Log.
        </p>
      </div>

      {records.length === 0 ? (
        <EmptyState
          title="No visitation log entries yet."
          description="Saved visitation records for this patient will appear here."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-[#E1E7EF]">
            <table className="w-full min-w-[850px] border-collapse text-left">
              <thead className="bg-[#F8FAFD]">
                <tr className="border-b border-[#E1E7EF]">
                  <th className="whitespace-nowrap px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setDateSort((current) =>
                          current === "asc" ? "desc" : "asc"
                        )
                      }
                      className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 transition hover:text-blue-600"
                    >
                      Date
                      <span className="text-sm">
                        {dateSort === "asc" ? "↑" : "↓"}
                      </span>
                    </button>
                  </th>

                  <th className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-700">
                        Complaint
                      </span>

                      <button
                        ref={(element) => {
                          filterButtonRefs.current.complaint = element;
                        }}
                        type="button"
                        onClick={() => toggleFilter("complaint")}
                        aria-label="Filter complaint"
                        className={`rounded-md p-1.5 transition hover:bg-[#E8F0F9] ${
                          complaintFilter ? "bg-blue-50" : ""
                        }`}
                      >
                        <FilterIcon active={!!complaintFilter} />
                      </button>
                    </div>
                  </th>

                  <th className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-700">
                        Medicine Given
                      </span>

                      <button
                        ref={(element) => {
                          filterButtonRefs.current.medicine = element;
                        }}
                        type="button"
                        onClick={() => toggleFilter("medicine")}
                        aria-label="Filter medicine"
                        className={`rounded-md p-1.5 transition hover:bg-[#E8F0F9] ${
                          medicineFilter ? "bg-blue-50" : ""
                        }`}
                      >
                        <FilterIcon active={!!medicineFilter} />
                      </button>
                    </div>
                  </th>

                  <th className="whitespace-nowrap px-4 py-3 text-sm font-medium text-gray-700">
                    Time In / Out
                  </th>

                  <th className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-700">
                        Nurse
                      </span>

                      <button
                        ref={(element) => {
                          filterButtonRefs.current.nurse = element;
                        }}
                        type="button"
                        onClick={() => toggleFilter("nurse")}
                        aria-label="Filter nurse"
                        className={`rounded-md p-1.5 transition hover:bg-[#E8F0F9] ${
                          nurseFilter ? "bg-blue-50" : ""
                        }`}
                      >
                        <FilterIcon active={!!nurseFilter} />
                      </button>
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E1E7EF]">
                {paginatedRecords.map((record) => (
                  <tr
                    key={record.id}
                    className="transition hover:bg-[#F8FAFD]"
                  >
                    <td className="whitespace-nowrap px-4 py-4 text-sm text-gray-700">
                      {record.visitDate
                        ? new Date(
                            `${record.visitDate.slice(0, 10)}T00:00:00`
                          ).toLocaleDateString()
                        : "—"}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-900">
                      {record.complaint || "—"}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-900">
                      {record.medicineGiven
                        ? `${record.medicineGiven}${
                            record.quantity ? ` × ${record.quantity}` : ""
                          }`
                        : "—"}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-sm text-gray-700">
                      {record.timeIn || "—"} / {record.timeOut || "—"}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-900">
                      {record.nod || "—"}
                    </td>
                  </tr>
                ))}

                {paginatedRecords.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-gray-500"
                    >
                      No visitation records match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredRecords.length > 0 && (
            <div className="mt-5 flex flex-col gap-3 border-t border-[#E1E7EF] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-gray-500">
                Showing {startIndex + 1}–
                {Math.min(
                  startIndex + ITEMS_PER_PAGE,
                  filteredRecords.length
                )}{" "}
                of {filteredRecords.length} visits
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) => Math.max(1, page - 1))
                  }
                  disabled={safeCurrentPage === 1}
                  className="rounded-lg border border-[#E1E7EF] px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F7F9FC] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="px-2 text-sm font-medium text-gray-700">
                  Page {safeCurrentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) =>
                      Math.min(totalPages, page + 1)
                    )
                  }
                  disabled={safeCurrentPage === totalPages}
                  className="rounded-lg border border-[#E1E7EF] px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F7F9FC] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {filterPopup}
    </div>
  );
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#D5E0ED] bg-[#F8FAFD] px-5 py-9 text-center">
      <p className="text-sm font-semibold text-[#475569]">{title}</p>
      <p className="mt-1 text-sm text-[#64748B]">{description}</p>
    </div>
  );
}


function formatStructuredLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function RecordField({
  label,
  value,
}: {
  label: string;
  value: StructuredValue;
}) {
  const displayValue =
    value === null || value === ""
      ? "—"
      : typeof value === "boolean"
        ? value
          ? "Yes"
          : "No"
        : String(value);

  return (
    <div className="min-w-0 border-b border-gray-200 px-3 py-2">
      <p className="text-xs font-medium text-gray-500">
        {label}
      </p>
      <p className="mt-1 break-words text-sm text-gray-900">
        {displayValue}
      </p>
    </div>
  );
}

function RecordGrid({
  fields,
  data,
  columns = 2,
}: {
  fields: string[];
  data: { [key: string]: StructuredValue };
  columns?: 1 | 2 | 3 | 4;
}) {
  const columnClass = {
    1: "grid-cols-1",
    2: "grid-cols-1 sm:grid-cols-2",
    3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
    4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
  }[columns];

  return (
    <div className={`grid ${columnClass} gap-x-4 px-2`}>
      {fields.map((field) => (
        <RecordField
          key={field}
          label={formatStructuredLabel(field)}
          value={data[field] ?? null}
        />
      ))}
    </div>
  );
}

function YesNoTable({
  data,
}: {
  data: { [key: string]: StructuredValue };
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[320px] border-collapse text-sm">
        <thead>
          <tr className="bg-gray-50 text-left text-xs text-gray-600">
            <th className="border border-gray-200 px-3 py-2">Condition</th>
            <th className="w-20 border border-gray-200 px-3 py-2 text-center">No</th>
            <th className="w-20 border border-gray-200 px-3 py-2 text-center">Yes</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(data).map(([field, answer]) => {
            const choices =
              answer && typeof answer === "object" && !Array.isArray(answer)
                ? answer as { [key: string]: StructuredValue }
                : {};

            return (
              <tr key={field}>
                <td className="border border-gray-200 px-3 py-2 text-gray-700">
                  {formatStructuredLabel(field)}
                </td>
                {(["no", "yes"] as const).map((choice) => (
                  <td
                    key={choice}
                    className="border border-gray-200 px-3 py-2 text-center"
                  >
                    {choices[choice] === (choice === "no" ? "No" : "Yes") ? (
                      <span className="font-bold text-green-800">✓</span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RecordOptions({
  title,
  options,
}: {
  title: string;
  options: { label: string; value: StructuredValue }[];
}) {
  return (
    <div className="border-b border-gray-200 px-3 py-3">
      <p className="mb-2 text-sm font-semibold text-gray-800">
        {title}
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const selected =
            option.value === option.label ||
            (typeof option.value === "string" &&
              option.value.toLowerCase() === option.label.toLowerCase());

          return (
            <div
              key={option.label}
              className="flex items-center gap-2 text-sm"
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded border text-xs ${
                  selected
                    ? "border-green-700 bg-green-50 font-bold text-green-800"
                    : "border-gray-300 text-transparent"
                }`}
              >
                ✓
              </span>

              <span className="text-gray-700">{option.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PhysicalExaminationTable({
  data,
}: {
  data: { [key: string]: StructuredValue };
}) {
  const columns = ["column_1", "column_2", "column_3", "column_4"];

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] border-collapse text-sm">
        <thead>
          <tr className="bg-gray-50 text-xs text-gray-600">
            <th className="border border-gray-200 px-3 py-2 text-left">
              Examination
            </th>
            {columns.map((column, index) => (
              <th key={column} className="border border-gray-200 px-3 py-2">
                Column {index + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.entries(data).map(([field, values]) => {
            const row =
              values && typeof values === "object" && !Array.isArray(values)
                ? values as { [key: string]: StructuredValue }
                : {};

            return (
              <tr key={field}>
                <td className="border border-gray-200 px-3 py-2 font-medium text-gray-700">
                  {formatStructuredLabel(field)}
                </td>
                {columns.map((column) => (
                  <td key={column} className="border border-gray-200 px-3 py-2 text-gray-800">
                    {row[column] == null || row[column] === ""
                      ? "—"
                      : String(row[column])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RecordSection({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-gray-300 bg-white">
      <div className="border-b border-gray-300 bg-gray-50 px-4 py-3">
        <h3 className="text-sm font-bold text-gray-800">
          {number}. {title}
        </h3>
      </div>

      {children}
    </section>
  );
}

function Layer3StructuredRecord({ record }: { record: StructuredRecord }) {
  return (
<div className="space-y-6">

                          {/* PART 1 */}

                          <section className="overflow-hidden rounded-lg border border-gray-200">

                            <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
                              <h3 className="font-semibold text-gray-800">
                                Part 1 — Student Health Information
                              </h3>
                            </div>

                            <div className="space-y-5 p-4">

                              {/* SECTION 1 — STUDENT AND FAMILY INFORMATION */}

                              <RecordSection number={1} title="Student and Family Information">
                                <div className="space-y-4 p-3">

                                  <RecordGrid
                                    fields={[
                                      "shs_grade_level",
                                      "section",
                                      "college_course",
                                      "level_and_block",
                                      "student_name",
                                      "civil_status",
                                      "gender",
                                      "preferred_gender",
                                      "student_address",
                                      "student_contact_number",
                                      "age",
                                      "birthday",
                                      "birthplace",
                                      "nationality",
                                      "religion",
                                    ]}
                                    data={record.part_1}
                                    columns={2}
                                  />

                                  <div>
                                    <h4 className="mb-2 text-sm font-semibold text-gray-700">
                                      Spouse Information
                                    </h4>
                                    <RecordGrid
                                      fields={[
                                        "spouse_name_if_married",
                                        "spouse_contact_number",
                                        "spouse_address",
                                        "spouse_occupation",
                                      ]}
                                      data={record.part_1}
                                      columns={2}
                                    />
                                  </div>

                                  <div>
                                    <h4 className="mb-2 text-sm font-semibold text-gray-700">
                                      Mother / Guardian Information
                                    </h4>
                                    <RecordGrid
                                      fields={[
                                        "mother_guardian_name",
                                        "mother_guardian_contact_number",
                                        "mother_guardian_address",
                                        "mother_guardian_occupation",
                                      ]}
                                      data={record.part_1}
                                      columns={2}
                                    />
                                  </div>

                                  <div>
                                    <h4 className="mb-2 text-sm font-semibold text-gray-700">
                                      Father Information
                                    </h4>
                                    <RecordGrid
                                      fields={[
                                        "father_name",
                                        "father_contact_number",
                                        "father_address",
                                        "father_occupation",
                                      ]}
                                      data={record.part_1}
                                      columns={2}
                                    />
                                  </div>

                                </div>
                              </RecordSection>

                              {/* SECTION 2 — MEDICAL HISTORY */}

                              <RecordSection number={2} title="Medical History">
                                <div className="p-3">
                                  <YesNoTable
                                    data={record.part_1.medical_history as {
                                      [key: string]: StructuredValue;
                                    }}
                                  />
                                </div>
                              </RecordSection>

                              {/* SECTION 3 — FAMILY HISTORY */}
                              <RecordSection number={3} title="Family History">
                                <div className="p-3">
                                  <YesNoTable
                                    data={record.part_1.family_history as {
                                      [key: string]: StructuredValue;
                                    }}
                                  />
                                </div>
                              </RecordSection>

                              {/* SECTION 4 — STUDENT EXPERIENCES */}
                              <RecordSection number={4} title="Student Experiences">
                                <div className="space-y-3 p-3">

                                  {(() => {
                                    const experiences = record.part_1.student_experiences;

                                    if (!experiences || typeof experiences !== "object" || Array.isArray(experiences)) {
                                      return <p className="text-sm text-gray-500">No student experience data available.</p>;
                                    }

                                    const hospitalization = experiences.hospitalization as {
                                      [key: string]: StructuredValue;
                                    } | null;

                                    const surgery = experiences.surgery_operation as {
                                      [key: string]: StructuredValue;
                                    } | null;

                                    const medication = experiences.special_medication as {
                                      [key: string]: StructuredValue;
                                    } | null;

                                    return (
                                      <>
                                        <RecordOptions
                                          title="Hospitalization"
                                          options={[
                                            { label: "No", value: hospitalization?.no ?? null },
                                            { label: "Yes", value: hospitalization?.yes ?? null },
                                          ]}
                                        />
                                        <RecordField
                                          label="Reason for Hospitalization"
                                          value={hospitalization?.reason ?? null}
                                        />

                                        <RecordOptions
                                          title="Surgery / Operation"
                                          options={[
                                            { label: "No", value: surgery?.no ?? null },
                                            { label: "Yes", value: surgery?.yes ?? null },
                                          ]}
                                        />
                                        <RecordField
                                          label="Reason for Surgery / Operation"
                                          value={surgery?.reason ?? null}
                                        />

                                        <RecordOptions
                                          title="Special Medication"
                                          options={[
                                            { label: "No", value: medication?.no ?? null },
                                            { label: "Yes", value: medication?.yes ?? null },
                                          ]}
                                        />
                                        <RecordField
                                          label="What Drugs?"
                                          value={medication?.what_drugs ?? null}
                                        />
                                      </>
                                    );
                                  })()}

                                </div>
                              </RecordSection>

                              {/* SECTION 5 — BOYS' AND GIRLS' HEALTH */}
                              <RecordSection number={5} title="Boys' and Girls' Health">
                                <div className="space-y-4 p-3">

                                  {/* BOYS' HEALTH */}

                                  <div>
                                    <h4 className="mb-2 text-sm font-semibold text-gray-700">
                                      Boys' Health
                                    </h4>

                                    {(() => {
                                      const boysHealth = record.part_1.boys_health;

                                      const data =
                                        boysHealth &&
                                        typeof boysHealth === "object" &&
                                        !Array.isArray(boysHealth)
                                          ? boysHealth as { [key: string]: StructuredValue }
                                          : {};

                                      return (
                                        <RecordOptions
                                          title="Circumcision"
                                          options={[
                                            { label: "Done", value: data.done ?? null },
                                            { label: "Not Done", value: data.not_done ?? null },
                                          ]}
                                        />
                                      );
                                    })()}
                                  </div>

                                 {/* GIRLS' HEALTH */}
                                  <div>
                                    <h4 className="mb-2 text-sm font-semibold text-gray-700">
                                      Girls' Health
                                    </h4>

                                    {(() => {
                                      const girlsHealth = record.part_1.girls_health;

                                      const data =
                                        girlsHealth &&
                                        typeof girlsHealth === "object" &&
                                        !Array.isArray(girlsHealth)
                                          ? girlsHealth as { [key: string]: StructuredValue }
                                          : {};

                                      const cycle =
                                        data.cycle &&
                                        typeof data.cycle === "object" &&
                                        !Array.isArray(data.cycle)
                                          ? data.cycle as { [key: string]: StructuredValue }
                                          : {};

                                      const flow =
                                        data.flow &&
                                        typeof data.flow === "object" &&
                                        !Array.isArray(data.flow)
                                          ? data.flow as { [key: string]: StructuredValue }
                                          : {};

                                      return (
                                        <>
                                          <RecordGrid
                                            fields={[
                                              "age_of_menarche",
                                              "last_menstrual_period",
                                            ]}
                                            data={data}
                                            columns={2}
                                          />

                                          <RecordOptions
                                            title="Menstrual Cycle"
                                            options={[
                                              { label: "Regular", value: cycle.regular_days ?? null },
                                              { label: "Irregular", value: cycle.irregular_days ?? null },
                                            ]}
                                          />

                                          <RecordOptions
                                            title="Menstrual Flow"
                                            options={[
                                              { label: "Minimal", value: flow.minimal ?? null },
                                              { label: "Moderate", value: flow.moderate ?? null },
                                              { label: "Profuse", value: flow.profuse ?? null },
                                            ]}
                                          />
                                        </>
                                      );
                                    })()}
                                  </div>

                                </div>
                              </RecordSection>

                              {/* SECTION 6 — PSYCHOSOCIAL HISTORY */}
                              <RecordSection number={6} title="Psychosocial History">
                                {(() => {
                                  const psychosocial = record.part_1.psychosocial_history;

                                  const data =
                                    psychosocial &&
                                    typeof psychosocial === "object" &&
                                    !Array.isArray(psychosocial)
                                      ? psychosocial as { [key: string]: StructuredValue }
                                      : {};

                                  const getObject = (value: StructuredValue) =>
                                    value && typeof value === "object" && !Array.isArray(value)
                                      ? value as { [key: string]: StructuredValue }
                                      : {};

                                  const closeFriend = getObject(data.close_friend);
                                  const drive = getObject(data.drive);
                                  const driveRegularly = getObject(drive.regularly);
                                  const drinkAlcohol = getObject(data.drink_alcohol);
                                  const smoke = getObject(data.smoke);
                                  const illicitDrugs = getObject(data.illicit_drugs);
                                  const regularUse = getObject(illicitDrugs.regular_use);
                                  const abuseExperienced = getObject(data.abuse_experienced);
                                  const abuse = getObject(data.abuse);
                                  const physical = getObject(abuse.physical);
                                  const sexual = getObject(abuse.sexual);
                                  const verbal = getObject(abuse.verbal);

                                  return (
                                    <div className="space-y-4 p-3">

                                      <RecordOptions
                                        title="Close Friend"
                                        options={[
                                          { label: "Yes", value: closeFriend.yes ?? null },
                                          { label: "No", value: closeFriend.no ?? null },
                                          { label: "Only One", value: closeFriend.only_one ?? null },
                                          { label: "More Than 1", value: closeFriend.more_than_one ?? null },
                                        ]}
                                      />

                                      <RecordOptions
                                        title="Drive"
                                        options={[
                                          { label: "Yes", value: drive.yes ?? null },
                                          { label: "No", value: drive.no ?? null },
                                        ]}
                                      />

                                      <RecordOptions
                                        title="Drive Regularly"
                                        options={[
                                          { label: "No", value: driveRegularly.no ?? null },
                                          { label: "Yes", value: driveRegularly.yes ?? null },
                                        ]}
                                      />

                                      <RecordOptions
                                        title="Drink Alcohol"
                                        options={[
                                          { label: "Yes", value: drinkAlcohol.yes ?? null },
                                          { label: "No", value: drinkAlcohol.no ?? null },
                                        ]}
                                      />

                                      <RecordGrid
                                        fields={["how_often", "how_much"]}
                                        data={drinkAlcohol}
                                        columns={2}
                                      />

                                      <RecordOptions
                                        title="Smoke"
                                        options={[
                                          { label: "Yes", value: smoke.yes ?? null },
                                          { label: "No", value: smoke.no ?? null },
                                        ]}
                                      />

                                      <RecordGrid
                                        fields={["sticks_per_day", "since_when"]}
                                        data={smoke}
                                        columns={2}
                                      />

                                      <RecordOptions
                                        title="Illicit Drugs"
                                        options={[
                                          { label: "Yes", value: illicitDrugs.yes ?? null },
                                          { label: "No", value: illicitDrugs.no ?? null },
                                        ]}
                                      />

                                      <RecordGrid
                                        fields={["kind"]}
                                        data={illicitDrugs}
                                        columns={1}
                                      />

                                      <RecordOptions
                                        title="Regular Use"
                                        options={[
                                          { label: "No", value: regularUse.no ?? null },
                                          { label: "Yes", value: regularUse.yes ?? null },
                                        ]}
                                      />

                                      <RecordOptions
                                        title="Abuse Experienced"
                                        options={[
                                          { label: "Yes", value: abuseExperienced.yes ?? null },
                                          { label: "No", value: abuseExperienced.no ?? null },
                                        ]}
                                      />

                                      <div>
                                        <h4 className="mb-2 text-sm font-semibold text-gray-700">
                                          Types of Abuse
                                        </h4>

                                        <RecordOptions
                                          title="Physical"
                                          options={[
                                            { label: "Yes", value: physical.yes ?? null },
                                            { label: "No", value: physical.no ?? null },
                                          ]}
                                        />

                                        <RecordOptions
                                          title="Sexual"
                                          options={[
                                            { label: "Yes", value: sexual.yes ?? null },
                                            { label: "No", value: sexual.no ?? null },
                                          ]}
                                        />

                                        <RecordOptions
                                          title="Verbal"
                                          options={[
                                            { label: "Yes", value: verbal.yes ?? null },
                                            { label: "No", value: verbal.no ?? null },
                                          ]}
                                        />
                                      </div>

                                    </div>
                                  );
                                })()}
                              </RecordSection>

                            </div>

                          </section>

                          {/* PART 2 */}

                          <section className="overflow-hidden rounded-lg border border-gray-200">

                            <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
                              <h3 className="font-semibold text-gray-800">
                                Part 2 — Physical Examination and Findings
                              </h3>
                            </div>

                            {/* SECTION 7 — PHYSICAL EXAMINATION */}
                              <RecordSection number={7} title="Physical Examination">
                                <div className="p-3">
                                  <PhysicalExaminationTable
                                    data={
                                      (record.part_2.physical_examination as {
                                        [key: string]: StructuredValue;
                                      } | null) ?? {}
                                    }
                                  />
                                </div>
                              </RecordSection>

                              {/* SECTION 8 — FINDINGS AND RECOMMENDATIONS */}
                              <RecordSection number={8} title="Findings and Recommendations">
                                <RecordGrid
                                  fields={[
                                    "other_significant_findings",
                                    "impressions",
                                    "recommendations",
                                  ]}
                                  data={
                                    (record.part_2.findings_and_recommendations as {
                                      [key: string]: StructuredValue;
                                    } | null) ?? {}
                                  }
                                />

                                <RecordOptions
                                  title="Fitness Certification"
                                  options={[
                                    {
                                      label: "Fit for Enrollment",
                                      value: (
                                        (record.part_2.findings_and_recommendations as any)
                                          ?.fitness_certification?.fit_for_enrollment
                                      ),
                                    },
                                    {
                                      label: "Not Fit for Enrollment",
                                      value: (
                                        (record.part_2.findings_and_recommendations as any)
                                          ?.fitness_certification?.not_fit_for_enrollment
                                      ),
                                    },
                                  ]}
                                />

                                <RecordGrid
                                  fields={["pending_reason"]}
                                  data={{
                                    pending_reason:
                                      (
                                        (record.part_2.findings_and_recommendations as any)
                                          ?.fitness_certification?.pending_reason
                                      ) ?? null,
                                  }}
                                />
                              </RecordSection>

                              {/* SECTION 9 — PHYSICIAN DETAILS */}
                              <RecordSection number={9} title="Physician Details">
                                <RecordGrid
                                  fields={["license_number", "date_of_examination"]}
                                  data={
                                    (record.part_2.physician_details as {
                                      [key: string]: StructuredValue;
                                    } | null) ?? {}
                                  }
                                />
                              </RecordSection>

                          </section>

                          <p className="text-xs leading-5 text-gray-400">
                            Structured data extracted from the CMDI Health Record using PaddleOCR.
                          </p>

                        </div>
  );
}


function OCRModal({
  document,
  onClose,
}: {
  document: Document;
  onClose: () => void;
}) {
  const ocr = document.ocrResult;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:max-w-5xl sm:rounded-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-[#E1E7EF] bg-white p-4 sm:p-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#0F2F8F]">
              Document OCR Result
            </h2>
            <p className="mt-0 truncate text-sm text-[#64748B]">
              {document.fileName}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="shrink-0 rounded-lg p-2 text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          {ocr ? (
            <>
              <div className="rounded-xl border border-[#E1E7EF] bg-white p-4">
                <div className="grid grid-cols-1 gap-4 text-center sm:grid-cols-2 lg:grid-cols-4">
                  <Info
                    label="Confidence"
                    value={
                      ocr.confidence !== null
                        ? `${ocr.confidence.toFixed(1)}%`
                        : "Not applicable"
                    }
                  />
                  <Info
                    label="Status"
                    value={ocr.status.toLowerCase() === "review" ? "REVIEWED" : ocr.status}
                  />
                  <Info label="Processing" value={ocr.processingMethod || "—"} />
                  <Info
                    label="Saved"
                    value={new Date(ocr.createdAt).toLocaleString()}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#E1E7EF] bg-[#F7F9FC] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                      Original File
                    </p>
                    <p className="mt-1 break-all text-sm font-semibold text-[#0F172A]">
                      {document.fileName}
                    </p>
                  </div>

                  {document.filePath && (
                    <a
                      href={`/api/documents/${document.id}/file`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-[#1E4FD8] px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-blue-700"
                    >
                      Open Original File
                    </a>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {ocr.structuredRecord &&
                Object.keys(ocr.structuredRecord).length > 0 ? (
                  <section className="overflow-hidden rounded-xl border border-green-200 bg-white shadow-sm">
                    <div className="border-b border-green-100 bg-green-50 p-4 sm:p-6">
                      <p className="text-xs font-bold uppercase tracking-wider text-green-600">
                        Layer 3
                      </p>
                      <h2 className="mt-0.5 text-base font-bold text-gray-800 sm:text-lg">
                        Structured Final Copy
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-gray-600">
                        The final version based on the reviewed Layer 2 digital copy.
                      </p>
                    </div>

                    <div className="p-4 sm:p-6">
                      <Layer3StructuredRecord record={ocr.structuredRecord} />
                    </div>
                  </section>
                ) : ocr.correctedText?.trim() ? (
                  <section className="overflow-hidden rounded-xl border border-green-200 bg-white shadow-sm">
                    <div className="border-b border-green-100 bg-green-50 p-4 sm:p-6">
                      <p className="text-xs font-bold uppercase tracking-wider text-green-600">
                        Layer 3
                      </p>
                      <h2 className="mt-0.5 text-base font-bold text-gray-800 sm:text-lg">
                        Structured Final Copy
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-gray-600">
                        The final corrected copy saved for this document.
                      </p>
                    </div>
                    <div className="p-4 sm:p-6">
                      <textarea
                        readOnly
                        value={ocr.correctedText}
                        rows={18}
                        aria-label="Final corrected OCR text"
                        className="w-full resize-y rounded-lg border border-green-200 bg-white px-4 py-3 text-sm leading-6 text-gray-700 outline-none"
                      />
                    </div>
                  </section>
                ) : (
                  <EmptyState
                    title="No final OCR result is available."
                    description="This document does not have saved structured information or corrected text."
                  />
                )}
              </div>
            </>
          ) : (
            <EmptyState
              title="This document has not been processed yet."
              description="OCR results will appear here after processing."
            />
          )}
        </div>
      </div>
    </div>
  );
}
