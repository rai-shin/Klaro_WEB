
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";
import { MEDICINE_DICTIONARY } from "@/lib/medicine-dictionary";

class InventoryError extends Error {}

export async function GET(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const patientIdParam = searchParams.get("patientId");

    const patientId = patientIdParam
      ? Number(patientIdParam)
      : undefined;

    if (
      patientIdParam &&
      (!Number.isInteger(patientId) || patientId! <= 0)
    ) {
      return NextResponse.json(
        { message: "Invalid patient ID." },
        { status: 400 }
      );
    }

    const visitationLogs = await prisma.visitationLog.findMany({
      where: patientId ? { patientId } : undefined,
      include: {
        patient: {
          select: {
            id: true,
            studentId: true,
            firstName: true,
            middleName: true,
            lastName: true,
            grade: true,
            section: true,
          },
        },
      },
      orderBy: [
        { visitDate: "desc" },
        { createdAt: "desc" },
      ],
    });

    return NextResponse.json(visitationLogs);
  } catch (error) {
    console.error("Get visitation logs error:", error);

    return NextResponse.json(
      { message: "Failed to fetch visitation records." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const body = await request.json();

    // Identify whether this is a registered patient or an unregistered visitor.
    const hasPatientId =
      body.patientId !== undefined &&
      body.patientId !== null &&
      String(body.patientId).trim() !== "";

    const patientId = hasPatientId
      ? Number(body.patientId)
      : null;

    const visitorName = String(body.visitorName ?? "").trim();

    const visitDate = String(body.visitDate ?? "").trim();
    const timeIn = String(body.timeIn ?? "").trim();

    const medicineGiven = String(body.medicineGiven ?? "").trim();
    const quantityInput = String(body.quantity ?? "").trim();

    // Adviser information
    const adviserInformed = String(
      body.adviserInformed ?? "No"
    ).trim();

    const adviserName =
      adviserInformed === "Yes"
        ? String(body.adviserName ?? "").trim()
        : "";

    if (
      !["Yes", "No", "N/A"].includes(adviserInformed)
    ) {
      return NextResponse.json(
        { message: "Invalid adviser informed selection." },
        { status: 400 }
      );
    }

    if (adviserInformed === "Yes" && !adviserName) {
      return NextResponse.json(
        { message: "Please enter the adviser's name." },
        { status: 400 }
      );
    }

    // Guardian information
    const guardianInformed = String(
      body.guardianInformed ?? "No"
    ).trim();

    const guardianName =
      guardianInformed === "Yes"
        ? String(body.guardianName ?? "").trim()
        : "";

    if (!["Yes", "No", "N/A"].includes(guardianInformed)) {
      return NextResponse.json(
        { message: "Invalid guardian informed selection." },
        { status: 400 }
      );
    }

    if (guardianInformed === "Yes" && !guardianName) {
      return NextResponse.json(
        { message: "Please enter the guardian's name." },
        { status: 400 }
      );
    }

    // A visitation must belong to either a registered patient
    // or an unregistered visitor, but not both.
    if (
      (patientId === null && !visitorName) ||
      (patientId !== null && visitorName)
    ) {
      return NextResponse.json(
        {
          message:
            "Provide either a registered patient or an unregistered visitor name.",
        },
        { status: 400 }
      );
    }

    if (
      patientId !== null &&
      (!Number.isInteger(patientId) || patientId <= 0)
    ) {
      return NextResponse.json(
        { message: "Invalid patient ID." },
        { status: 400 }
      );
    }

    if (!visitDate || !timeIn) {
      return NextResponse.json(
        { message: "Visit date and time in are required." },
        { status: 400 }
      );
    }

    // Store the calendar date without shifting it across time zones.
    const parsedDate = new Date(`${visitDate}T00:00:00.000Z`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== visitDate
    ) {
      return NextResponse.json(
        { message: "Invalid visit date." },
        { status: 400 }
      );
    }

    // Medicine and quantity must either both be provided or both be empty.
    if (Boolean(medicineGiven) !== Boolean(quantityInput)) {
      return NextResponse.json(
        {
          message: "Please select a medicine and enter its quantity.",
        },
        { status: 400 }
      );
    }

    let quantity = 0;

    if (medicineGiven) {
      if (!MEDICINE_DICTIONARY.includes(medicineGiven)) {
        return NextResponse.json(
          {
            message:
              "Please select a medicine from the approved medicine list.",
          },
          { status: 400 }
        );
      }

      quantity = Number(quantityInput);

      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        return NextResponse.json(
          {
            message:
              "Medicine quantity must be a positive whole number.",
          },
          { status: 400 }
        );
      }
    }

   const result = await prisma.$transaction(
  async (tx) => {
    // Snapshot the patient's classification when the visit is created.
    let visitPatientType: string = "Others";
    let visitOtherPatientType:
      | "VISITOR"
      | "STAFF"
      | "FACULTY"
      | null = "VISITOR";

    // Classify unregistered patients using the submitted field.
    if (patientId === null) {
      const otherTypeInput = String(
        body.courseYearBlock ?? ""
      ).trim().toUpperCase();

      if (otherTypeInput === "STAFF") {
        visitOtherPatientType = "STAFF";
      } else if (otherTypeInput === "FACULTY") {
        visitOtherPatientType = "FACULTY";
      }
    }

    if (patientId !== null) {
      const patient = await tx.patient.findUnique({
        where: { id: patientId },
        select: {
          id: true,
          patientType: true,
          otherPatientType: true,
        },
      });

      if (!patient) {
        throw new InventoryError("PATIENT_NOT_FOUND");
      }

      visitPatientType = patient.patientType;
      visitOtherPatientType = patient.otherPatientType;
    }

        // Create the visitation with its own patient-type snapshot.
        // It will also roll back if inventory deduction fails.
        const visitationLog = await tx.visitationLog.create({
          data: {
            patientId,
            patientType: visitPatientType,
            otherPatientType: visitOtherPatientType,
            visitorName: patientId === null ? visitorName : null,
            visitDate: parsedDate,
            timeIn,
            courseYearBlock: body.courseYearBlock || null,
            complaint: body.complaint || null,
            signature: body.signature || null,
            medicineGiven: medicineGiven || null,
            quantity: quantityInput || null,
            adviserInformed,
            adviserName: adviserName || null,
            guardianInformed,
            guardianName: guardianName || null,
            finalEvaluation: body.finalEvaluation || null,
            timeOut: body.timeOut || null,
            nod: body.nod || null,
          },
          include: {
            patient: {
              select: {
                id: true,
                studentId: true,
                firstName: true,
                middleName: true,
                lastName: true,
                grade: true,
                section: true,
              },
            },
          },
        });

        // No medicine selected: save the visitation without stock deduction.
        if (!medicineGiven) {
          return visitationLog;
        }

        const medicine = await tx.medicine.findUnique({
          where: { name: medicineGiven },
          include: {
            batches: {
              where: {
                remaining: { gt: 0 },
                expirationDate: { gte: parsedDate },
              },
              orderBy: [
                { expirationDate: "asc" },
                { dateIn: "asc" },
                { id: "asc" },
              ],
            },
          },
        });

        if (!medicine) {
          throw new InventoryError("MEDICINE_NOT_IN_INVENTORY");
        }

        const availableStock = medicine.batches.reduce(
          (sum, batch) => sum + batch.remaining,
          0
        );

        if (availableStock < quantity) {
          throw new InventoryError("INSUFFICIENT_STOCK");
        }

        // FEFO: deduct from the earliest-expiring batch first.
        let quantityToDeduct = quantity;

        for (const batch of medicine.batches) {
          if (quantityToDeduct === 0) break;

          const deduction = Math.min(
            batch.remaining,
            quantityToDeduct
          );

          // Conditional update prevents deducting stock that has
          // already been consumed by another request.
          const updateResult = await tx.medicineBatch.updateMany({
            where: {
              id: batch.id,
              remaining: { gte: deduction },
            },
            data: {
              remaining: { decrement: deduction },
            },
          });

          if (updateResult.count !== 1) {
            throw new InventoryError("STOCK_CHANGED");
          }

          await tx.medicineTransaction.create({
            data: {
              batchId: batch.id,
              visitationLogId: visitationLog.id,
              type: "DISPENSED",
              quantity: deduction,
              notes: `Dispensed during visitation #${visitationLog.id}`,
            },
          });

          quantityToDeduct -= deduction;
        }

        if (quantityToDeduct > 0) {
          throw new InventoryError("INSUFFICIENT_STOCK");
        }

        return visitationLog;
      },
      {
        isolationLevel: "Serializable",
      }
    );

    // ----------------------------------------------
    // SAVE STOCK DISPENSING ACTIVITY
    // ----------------------------------------------

    if (medicineGiven) {
      try {
        const session = await getCurrentSession();

        if (session) {
          await prisma.activityLog.create({
            data: {
              type: "STOCK",
              action: "Stock",
              details: `Dispensed ${quantity} units of ${medicineGiven}.`,
              userId: session.user.id,
            },
          });
        }
      } catch (activityError) {
        // Activity logging must not cause a successful
        // visitation or inventory transaction to fail.
        console.error(
          "[Klaro Stock] Failed to save dispensing activity:",
          activityError
        );
      }
    }

    return NextResponse.json(
      {
        message: medicineGiven
          ? "Visitation saved and medicine inventory updated successfully."
          : "Visitation record saved successfully.",
        visitationLog: result,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof InventoryError) {
      switch (error.message) {
        case "PATIENT_NOT_FOUND":
          return NextResponse.json(
            { message: "Patient not found." },
            { status: 404 }
          );

        case "MEDICINE_NOT_IN_INVENTORY":
          return NextResponse.json(
            {
              message:
                "This medicine has no inventory record. Please record a delivery first.",
            },
            { status: 400 }
          );

        case "INSUFFICIENT_STOCK":
          return NextResponse.json(
            {
              message:
                "Insufficient unexpired stock for this medicine.",
            },
            { status: 400 }
          );

        case "STOCK_CHANGED":
          return NextResponse.json(
            {
              message:
                "Inventory changed while processing. Please try again.",
            },
            { status: 409 }
          );
      }
    }

    console.error("Create visitation log error:", error);

    return NextResponse.json(
      { message: "Failed to save visitation record." },
      { status: 500 }
    );
  }
}
