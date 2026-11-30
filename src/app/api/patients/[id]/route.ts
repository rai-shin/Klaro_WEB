
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

const editableFields = [
  "studentId",
  "firstName",
  "middleName",
  "lastName",
  "dateOfBirth",
  "age",
  "sex",
  "grade",
  "section",
  "contactNumber",
  "address",
  "program",
] as const;

export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const { id } = await params;
    const patientId = Number(id);

    if (!Number.isInteger(patientId) || patientId <= 0) {
      return NextResponse.json(
        { message: "Invalid patient ID." },
        { status: 400 }
      );
    }

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      include: {
        clinicRecords: {
          orderBy: { visitDate: "desc" },
        },
        visitationLogs: {
          orderBy: [
            { visitDate: "desc" },
            { createdAt: "desc" },
          ],
        },
        documents: {
          orderBy: { createdAt: "desc" },
          include: {
            ocrResult: true,
          },
        },
      },
    });

    if (!patient) {
      return NextResponse.json(
        { message: "Patient not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(patient);
  } catch (error) {
    console.error("Get patient error:", error);

    return NextResponse.json(
      { message: "Failed to fetch patient." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: RouteContext
) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const { id } = await params;
    const patientId = Number(id);

    if (!Number.isInteger(patientId) || patientId <= 0) {
      return NextResponse.json(
        { message: "Invalid patient ID." },
        { status: 400 }
      );
    }

    const body = await request.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { message: "Invalid request body." },
        { status: 400 }
      );
    }

    // ----------------------------------------------
    // ARCHIVE / RESTORE
    // Keeps the existing Patient List behavior.
    // ----------------------------------------------

    if (
      Object.keys(body).length === 1 &&
      typeof body.isArchived === "boolean"
    ) {
      const isArchived = body.isArchived;

      const existingPatient = await prisma.patient.findUnique({
        where: { id: patientId },
        select: { id: true },
      });

      if (!existingPatient) {
        return NextResponse.json(
          { message: "Patient not found." },
          { status: 404 }
        );
      }

      const patient = await prisma.patient.update({
        where: { id: patientId },
        data: {
          isArchived,
          archivedAt: isArchived ? new Date() : null,
        },
      });

      if (isArchived) {
        try {
          const session = await getCurrentSession();

          if (session) {
            await prisma.activityLog.create({
              data: {
                type: "ARCHIVE",
                action: "Archive",
                details: "Archived a patient record.",
                entityType: "PATIENT",
                entityId: String(patient.id),
                userId: session.user.id,
              },
            });
          }
        } catch (activityError) {
          console.error(
            "[Klaro Archive] Failed to save patient archive activity:",
            activityError
          );
        }
      }

      return NextResponse.json({
        message: isArchived
          ? "Patient archived successfully."
          : "Patient restored successfully.",
        patient,
      });
    }

    // ----------------------------------------------
    // UPDATE PATIENT INFORMATION
    // ----------------------------------------------

    const updateData: Record<string, unknown> = {};

    for (const field of editableFields) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        updateData[field] = body[field];
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { message: "No valid patient information was provided." },
        { status: 400 }
      );
    }

    const existingPatient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });

    if (!existingPatient) {
      return NextResponse.json(
        { message: "Patient not found." },
        { status: 404 }
      );
    }

    // Required text fields
    for (const field of ["studentId", "firstName", "lastName"] as const) {
      if (
        field in updateData &&
        (typeof updateData[field] !== "string" ||
          !(updateData[field] as string).trim())
      ) {
        return NextResponse.json(
          { message: `${field} is required.` },
          { status: 400 }
        );
      }
    }

    // Optional text fields
    const optionalTextFields = [
      "middleName",
      "sex",
      "grade",
      "section",
      "contactNumber",
      "address",
      "program",
    ] as const;

    for (const field of optionalTextFields) {
      if (field in updateData) {
        const value = updateData[field];

        if (value !== null && typeof value !== "string") {
          return NextResponse.json(
            { message: `Invalid value for ${field}.` },
            { status: 400 }
          );
        }

        if (typeof value === "string") {
          updateData[field] = value.trim() || null;
        }
      }
    }

    // Trim required text fields
    for (const field of ["studentId", "firstName", "lastName"] as const) {
      if (field in updateData && typeof updateData[field] === "string") {
        updateData[field] = (updateData[field] as string).trim();
      }
    }

    // Age
    if ("age" in updateData) {
      const age = updateData.age;

      if (
        age !== null &&
        (!Number.isInteger(age) || (age as number) < 0)
      ) {
        return NextResponse.json(
          { message: "Age must be a valid non-negative whole number." },
          { status: 400 }
        );
      }
    }

    // Date of birth
    if ("dateOfBirth" in updateData) {
      const dateValue = updateData.dateOfBirth;

      if (dateValue === "" || dateValue === null) {
        updateData.dateOfBirth = null;
      } else if (typeof dateValue === "string") {
        const parsedDate = new Date(dateValue);

        if (Number.isNaN(parsedDate.getTime())) {
          return NextResponse.json(
            { message: "Date of birth is invalid." },
            { status: 400 }
          );
        }

        updateData.dateOfBirth = parsedDate;
      } else {
        return NextResponse.json(
          { message: "Date of birth is invalid." },
          { status: 400 }
        );
      }
    }

    const patient = await prisma.patient.update({
      where: { id: patientId },
      data: updateData,
    });

    return NextResponse.json({
      message: "Patient information updated successfully.",
      patient,
    });
  } catch (error) {
    console.error("Update patient error:", error);

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { message: "That Student ID is already assigned to another patient." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { message: "Failed to update patient information." },
      { status: 500 }
    );
  }
}
