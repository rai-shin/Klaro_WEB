
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppLayout from "@/components/AppLayout";

type Patient = {
  id: number;
  studentId: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  program: string | null;
  grade: string | null;
  section: string | null;
  sex: string | null;
  archivedAt: string | null;
};

export default function ArchivedPatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function fetchArchivedPatients() {
    try {
      setLoading(true);
      setError("");

      const response = await fetch("/api/patients?archived=true");

      if (!response.ok) {
        throw new Error("Failed to fetch archived patients.");
      }

      const data = await response.json();
      setPatients(data);
    } catch (error) {
      console.error(error);
      setError("Unable to load archived patient records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      void fetchArchivedPatients();
    });
  }, []);

  async function handleRestore(patient: Patient) {
    const confirmed = window.confirm(
      `Are you sure you want to restore ${patient.firstName} ${patient.lastName}?`
    );

    if (!confirmed) return;

    try {
      const response = await fetch(`/api/patients/${patient.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ isArchived: false }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to restore patient.");
      }

      await fetchArchivedPatients();
    } catch (error) {
      console.error("Restore patient error:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Unable to restore patient."
      );
    }
  }

  const filteredPatients = patients.filter((patient) => {
    const searchValue = search.toLowerCase().trim();

    const fullName =
      `${patient.firstName} ${patient.middleName ?? ""} ${patient.lastName}`.toLowerCase();

    return (
      fullName.includes(searchValue) ||
      patient.studentId.toLowerCase().includes(searchValue) ||
      (patient.program ?? "").toLowerCase().includes(searchValue) ||
      (patient.grade ?? "").toLowerCase().includes(searchValue) ||
      (patient.section ?? "").toLowerCase().includes(searchValue)
    );
  });

  return (
    <AppLayout>
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl font-bold text-gray-800 sm:text-2xl">
                Archived Patients
              </h1>
              <p className="mt-1 text-sm text-gray-500">
                View and restore archived school clinic patients.
              </p>
            </div>

            <Link
              href="/patients"
              className="w-full rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-center text-sm font-medium text-gray-700 transition hover:bg-gray-50 sm:w-auto"
            >
              Back to Master List
            </Link>
          </div>

          <div className="mb-5 rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:p-4">
            <input
              type="text"
              placeholder="Search archived patients..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {error && (
            <div className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-[950px] w-full">
                <thead className="border-b border-gray-200 bg-gray-50">
                  <tr>
                    <th className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Patient ID
                    </th>
                    <th className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Full Name
                    </th>
                    <th className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Program
                    </th>
                    <th className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Year Level
                    </th>
                    <th className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Section
                    </th>
                    <th className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Gender
                    </th>
                    <th className="px-4 py-4 text-right text-xs font-semibold uppercase tracking-wide text-gray-500 sm:px-6">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-sm text-gray-500">
                        Loading archived patients...
                      </td>
                    </tr>
                  ) : filteredPatients.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center">
                        <p className="text-sm font-medium text-gray-700">
                          No archived patients found
                        </p>
                        <p className="mt-1 text-sm text-gray-400">
                          Archived patient records will appear here.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredPatients.map((patient) => (
                      <tr key={patient.id} className="transition hover:bg-gray-50">
                        <td className="px-4 py-4 text-sm font-medium text-gray-800 sm:px-6">
                          {patient.studentId}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-700 sm:px-6">
                          {patient.firstName}{" "}
                          {patient.middleName ? `${patient.middleName} ` : ""}
                          {patient.lastName}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-600 sm:px-6">
                          {patient.program || "—"}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-600 sm:px-6">
                          {patient.grade || "—"}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-600 sm:px-6">
                          {patient.section || "—"}
                        </td>
                        <td className="px-4 py-4 text-sm text-gray-600 sm:px-6">
                          {patient.sex || "—"}
                        </td>
                        <td className="px-4 py-4 text-right sm:px-6">
                          <Link
                            href={`/patients/${patient.id}`}
                            className="mr-3 text-sm font-medium text-blue-600 hover:text-blue-800"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleRestore(patient)}
                            className="text-sm font-medium text-green-600 hover:text-green-800"
                          >
                            Restore
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!loading && filteredPatients.length > 0 && (
              <div className="border-t border-gray-100 px-4 py-4 text-sm text-gray-500 sm:px-6">
                Showing {filteredPatients.length} archived patient(s)
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
