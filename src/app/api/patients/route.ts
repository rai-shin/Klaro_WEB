
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth-guard";

const OTHER_PATIENT_TYPES = ["VISITOR", "STAFF", "FACULTY"] as const;

export async function GET(request: NextRequest) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const search = request.nextUrl.searchParams.get("search")?.trim() || "";
    const archived = request.nextUrl.searchParams.get("archived") === "true";

    const patients = await prisma.patient.findMany({
      where: {
        isArchived: archived,
        ...(search
          ? {
              OR: [
                {
                  studentId: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
                {
                  firstName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
                {
                  middleName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
                {
                  lastName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
              ],
            }
          : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(patients);
  } catch (error) {
    console.error("Get patients error:", error);

    return NextResponse.json(
      {
        message: "Failed to fetch patients.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const body = await request.json();

    const {
      patientType,
      otherPatientType,
      studentId,
      firstName,
      middleName,
      lastName,
      dateOfBirth,
      sex,
      grade,
      section,
      contactNumber,
      address,
      program,
    } = body;

    const type = patientType || "Student";

    if (!["Student", "Others"].includes(type)) {
      return NextResponse.json(
        { message: "Invalid patient type." },
        { status: 400 }
      );
    }

    if (!firstName?.trim() || !lastName?.trim()) {
      return NextResponse.json(
        { message: "First name and last name are required." },
        { status: 400 }
      );
    }

    const normalizedOtherPatientType =
      type === "Others" ? otherPatientType : null;

    if (
      type === "Others" &&
      !OTHER_PATIENT_TYPES.includes(normalizedOtherPatientType)
    ) {
      return NextResponse.json(
        { message: "Please select a valid other patient category." },
        { status: 400 }
      );
    }

    const normalizedStudentId =
      type === "Student" ? studentId?.trim() || null : null;

    if (normalizedStudentId) {
      const existingPatient = await prisma.patient.findUnique({
        where: { studentId: normalizedStudentId },
      });

      if (existingPatient) {
        return NextResponse.json(
          { message: "A patient with this Student ID already exists." },
          { status: 409 }
        );
      }
    }

    const parsedBirthdate = dateOfBirth
      ? new Date(dateOfBirth)
      : null;

    let calculatedAge: number | null = null;

    if (parsedBirthdate && !Number.isNaN(parsedBirthdate.getTime())) {
      const today = new Date();
      calculatedAge =
        today.getFullYear() -
        parsedBirthdate.getFullYear();

      const birthdayNotReached =
        today.getMonth() < parsedBirthdate.getMonth() ||
        (today.getMonth() === parsedBirthdate.getMonth() &&
          today.getDate() < parsedBirthdate.getDate());

      if (birthdayNotReached) calculatedAge--;
    }

    const patient = await prisma.patient.create({
      data: {
        patientType: type,
        otherPatientType: normalizedOtherPatientType,
        studentId: normalizedStudentId,
        firstName: firstName.trim(),
        middleName: middleName?.trim() || null,
        lastName: lastName.trim(),
        dateOfBirth: parsedBirthdate,
        age: calculatedAge,
        sex: sex || null,
        grade: type === "Student" ? grade || null : null,
        section: type === "Student" ? section || null : null,
        contactNumber: contactNumber || null,
        address: address || null,
        program: type === "Student" ? program || null : null,
      },
    });

    return NextResponse.json(
      {
        message: "Patient created successfully.",
        patient,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create patients error:", error);

    return NextResponse.json(
      { message: "Failed to create patient." },
      { status: 500 }
    );
  }
}
