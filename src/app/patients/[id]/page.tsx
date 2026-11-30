
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import Sidebar from "@/components/Sidebar";
import OCRWorkflow from "@/components/OCRWorkflow";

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

type OCRResult = {
  id: number;
  originalText: string;
  correctedText: string;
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
  studentId: string;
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
  studentId: string;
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

function getPatientForm(patient: Patient): PatientForm {
  return {
    studentId: patient.studentId || "",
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
  const [archivingDocumentId, setArchivingDocumentId] =
    useState<number | null>(null);
  const [documentError, setDocumentError] = useState("");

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

  function updateField(
    field: keyof PatientForm,
    value: string
  ) {
    setForm((current) =>
      current ? { ...current, [field]: value } : current
    );
  }

  async function savePatientChanges() {
    if (!patient || !form) return;

    if (
      !form.studentId.trim() ||
      !form.firstName.trim() ||
      !form.lastName.trim()
    ) {
      setSaveError("Student ID, first name, and last name are required.");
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
          studentId: form.studentId.trim(),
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

    const confirmed = window.confirm(
      `Archive "${document.fileName}"? You can restore it later from Settings → History.`
    );

    if (!confirmed) return;

    try {
      setArchivingDocumentId(document.id);
      setDocumentError("");

      const response = await fetch(
        `/api/documents/${document.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isArchived: true,
          }),
        }
      );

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

  if (loading) {
    return (
      <PageShell
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      >
        <p className="text-sm text-[#64748B]">Loading patient...</p>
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
    patient.firstName,
    patient.middleName,
    patient.lastName,
  ]
    .filter(Boolean)
    .join(" ");

  const initials = [
    patient.firstName?.[0],
    patient.lastName?.[0],
  ]
    .filter(Boolean)
    .join("")
    .toUpperCase();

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

            {/* PATIENT HEADER */}
            <section className="mb-6 overflow-hidden rounded-xl border border-[#E1E7EF] bg-white shadow-sm">
              <div className="h-2 bg-gradient-to-r from-[#1E4FD8] to-[#CDEEE6]" />

              <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#E8F0F9] text-lg font-bold text-[#0F2F8F]">
                    {initials || "P"}
                  </div>

                  <div className="min-w-0">
                    <h1 className="break-words text-xl font-bold text-[#0F2F8F] sm:text-2xl">
                      {fullName}
                    </h1>

                    <p className="mt-1 text-sm text-[#64748B]">
                      {patient.studentId}
                      {patient.program ? ` · ${patient.program}` : ""}
                      {patient.grade ? ` · ${patient.grade}` : ""}
                      {patient.section ? ` · ${patient.section}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={
                      isEditing
                        ? savePatientChanges
                        : startEditing
                    }
                    disabled={saving}
                    className="rounded-lg bg-[#1E4FD8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving
                      ? "Saving..."
                      : isEditing
                        ? "Save Changes"
                        : "Edit info"}
                  </button>
                </div>
              </div>
            </section>

            {/* PATIENT INFORMATION */}
            <section className="mb-6 rounded-xl border border-[#E1E7EF] bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-[#0F2F8F]">
                    Patient Information
                  </h2>
                  <p className="mt-1 text-sm text-[#64748B]">
                    Personal and student information.
                  </p>
                </div>

                {isEditing && (
                  <span className="w-fit rounded-full bg-[#E8F0F9] px-3 py-1 text-xs font-medium text-[#1E4FD8]">
                    Editing information
                  </span>
                )}
              </div>

              {saveSuccess && (
                <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                  {saveSuccess}
                </div>
              )}

              {saveError && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {saveError}
                </div>
              )}

              {isEditing && form ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <FormField
                    label="Student ID"
                    value={form.studentId}
                    onChange={(value) => updateField("studentId", value)}
                    required
                  />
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
                  <Info label="Full Name" value={fullName} />
                  <Info label="Student ID" value={patient.studentId} />
                  <Info label="Program" value={patient.program || "—"} />
                  <Info label="Year Level" value={patient.grade || "—"} />
                  <Info label="Section" value={patient.section || "—"} />
                  <Info label="Gender" value={patient.sex || "—"} />
                  <Info
                    label="Age"
                    value={patient.age !== null ? String(patient.age) : "—"}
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
                  />
                  <Info
                    label="Contact Number"
                    value={patient.contactNumber || "—"}
                  />
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Info label="Address" value={patient.address || "—"} />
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
                    onArchiveDocument={archiveDocument}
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
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#64748B]">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>

      <input
        type={type}
        value={value}
        required={required}
        min={type === "number" ? "0" : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-[#E1E7EF] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none transition placeholder:text-[#94A3B8] focus:border-[#1E4FD8] focus:ring-2 focus:ring-blue-100"
      />
    </label>
  );
}

function Info({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
        {label}
      </p>
      <p className="mt-1 break-words text-sm leading-6 text-[#0F172A]">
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
  return (
    <div>
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-[#0F2F8F]">
          Clinic records
        </h2>
        <p className="mt-1 text-sm text-[#64748B]">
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
        <div className="divide-y divide-[#E1E7EF]">
          {documents.map((document) => (
            <div
              key={document.id}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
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
                  <p className="break-all text-sm font-semibold text-[#0F172A]">
                    {document.fileName}
                  </p>

                  <p className="mt-1 text-xs text-[#64748B]">
                    Uploaded{" "}
                    {new Date(document.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-[52px] sm:pl-0">
                <button
                  type="button"
                  onClick={() => onSelectDocument(document)}
                  className="rounded-lg bg-[#1E4FD8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  View
                </button>

                <button
                  type="button"
                  onClick={() => onArchiveDocument(document)}
                  disabled={archivingDocumentId === document.id}
                  className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {archivingDocumentId === document.id
                    ? "Archiving..."
                    : "Archive"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VisitationTab({
  records,
}: {
  records: VisitationLog[];
}) {
  return (
    <div>
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-[#0F2F8F]">
          Visitation log
        </h2>
        <p className="mt-1 text-sm text-[#64748B]">
          Records entered through the Visitation Log.
        </p>
      </div>

      {records.length === 0 ? (
        <EmptyState
          title="No visitation log entries yet."
          description="Saved visitation records for this patient will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E1E7EF]">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead className="bg-[#F8FAFD]">
              <tr className="border-b border-[#E1E7EF]">
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Date
                </th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Complaint
                </th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Medicine Given
                </th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Time In / Out
                </th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Nurse
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E1E7EF]">
              {records.map((record) => (
                <tr
                  key={record.id}
                  className="transition hover:bg-[#F8FAFD]"
                >
                  <td className="whitespace-nowrap px-4 py-4 text-sm text-[#475569]">
                    {record.visitDate
                      ? new Date(
                          `${record.visitDate.slice(0, 10)}T00:00:00`
                        ).toLocaleDateString()
                      : "—"}
                  </td>

                  <td className="px-4 py-4 text-sm text-[#0F172A]">
                    {record.complaint || "—"}
                  </td>

                  <td className="px-4 py-4 text-sm text-[#0F172A]">
                    {record.medicineGiven
                      ? `${record.medicineGiven}${
                          record.quantity ? ` × ${record.quantity}` : ""
                        }`
                      : "—"}
                  </td>

                  <td className="whitespace-nowrap px-4 py-4 text-sm text-[#475569]">
                    {record.timeIn || "—"} / {record.timeOut || "—"}
                  </td>

                  <td className="px-4 py-4 text-sm text-[#0F172A]">
                    {record.nod || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
            <p className="mt-1 truncate text-sm text-[#64748B]">
              {document.fileName}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg border border-[#E1E7EF] px-3 py-2 text-sm font-medium text-[#475569] transition hover:bg-[#F7F9FC]"
          >
            Close
          </button>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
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

          {ocr ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Info
                  label="Confidence"
                  value={
                    ocr.confidence !== null
                      ? `${ocr.confidence.toFixed(1)}%`
                      : "Not applicable"
                  }
                />
                <Info label="Status" value={ocr.status} />
                <Info label="Processing" value={ocr.processingMethod || "—"} />
                <Info
                  label="Saved"
                  value={new Date(ocr.createdAt).toLocaleString()}
                />
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-semibold text-[#475569]">
                    Original OCR / Extracted Text
                  </p>
                  <textarea
                    readOnly
                    value={ocr.originalText}
                    rows={16}
                    className="w-full resize-y rounded-lg border border-[#E1E7EF] bg-[#F7F9FC] px-4 py-3 text-sm leading-6 text-[#475569] outline-none"
                  />
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold text-[#475569]">
                    Corrected Text
                  </p>
                  <textarea
                    readOnly
                    value={ocr.correctedText}
                    rows={16}
                    className="w-full resize-y rounded-lg border border-blue-200 bg-blue-50/30 px-4 py-3 text-sm leading-6 text-[#475569] outline-none"
                  />
                </div>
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
