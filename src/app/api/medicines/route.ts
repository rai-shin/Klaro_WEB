
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";
import { MEDICINE_DICTIONARY } from "@/lib/medicine-dictionary";

// Convert a YYYY-MM-DD date into a UTC date without timezone shifting.
function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return date;
}

// GET: Fetch all medicine inventory records.
export async function GET(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() ?? "";

  try {
    const medicines = await prisma.medicine.findMany({
      where: search
        ? {
            name: {
              contains: search,
              mode: "insensitive",
            },
          }
        : undefined,
      include: {
        batches: {
          include: {
            transactions: {
              where: {
                type: "DISPENSED",
              },
              select: {
                quantity: true,
              },
            },
          },
          orderBy: [
            { expirationDate: "asc" },
            { dateIn: "asc" },
          ],
        },
      },
      orderBy: {
        name: "asc",
      },
    });

    const inventory = medicines.map((medicine) => {
      const batches = medicine.batches.map((batch) => {
        const totalOut = batch.transactions.reduce(
          (sum, transaction) => sum + transaction.quantity,
          0
        );

        return {
          id: batch.id,
          dateIn: batch.dateIn,
          expirationDate: batch.expirationDate,
          totalIn: batch.totalIn,
          totalOut,
          remaining: batch.remaining,
        };
      });

      return {
        id: medicine.id,
        name: medicine.name,
        totalIn: batches.reduce((sum, batch) => sum + batch.totalIn, 0),
        totalOut: batches.reduce((sum, batch) => sum + batch.totalOut, 0),
        availableStock: batches.reduce(
          (sum, batch) => sum + batch.remaining,
          0
        ),
        batches,
      };
    });

    return NextResponse.json(inventory);
  } catch (error) {
    console.error("Get medicine inventory error:", error);

    return NextResponse.json(
      { message: "Failed to fetch medicine inventory." },
      { status: 500 }
    );
  }
}

// POST: Add a new medicine delivery batch.
export async function POST(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const body = await request.json();

    const name = String(body.name ?? "").trim();
    const dateIn = parseDate(body.dateIn);
    const expirationDate = parseDate(body.expirationDate);
    const totalIn = Number(body.totalIn);

    const isOtherMedicine = body.isOtherMedicine === true;

    if (!name) {
      return NextResponse.json(
        { message: "Please provide a medicine name." },
        { status: 400 }
      );
    }

    if (!isOtherMedicine && !MEDICINE_DICTIONARY.includes(name)) {
      return NextResponse.json(
        { message: "Please select a medicine from the approved medicine list." },
        { status: 400 }
      );
    }

    if (!dateIn || !expirationDate) {
      return NextResponse.json(
        { message: "Please provide valid received and expiration dates." },
        { status: 400 }
      );
    }

    if (expirationDate < dateIn) {
      return NextResponse.json(
        { message: "Expiration date cannot be earlier than the received date." },
        { status: 400 }
      );
    }

    if (!Number.isSafeInteger(totalIn) || totalIn <= 0) {
      return NextResponse.json(
        { message: "Received quantity must be a positive whole number." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const medicine = await tx.medicine.upsert({
        where: { name },
        update: {},
        create: { name },
      });

      const batch = await tx.medicineBatch.create({
        data: {
          medicineId: medicine.id,
          dateIn,
          expirationDate,
          totalIn,
          remaining: totalIn,
        },
      });

      await tx.medicineTransaction.create({
        data: {
          batchId: batch.id,
          type: "STOCK_IN",
          quantity: totalIn,
          notes: "Medicine delivery received",
        },
      });

      return {
        id: medicine.id,
        name: medicine.name,
        batch,
      };
    });

    // ----------------------------------------------
    // SAVE STOCK ACTIVITY
    // ----------------------------------------------

    try {
      const session = await getCurrentSession();

      if (session) {
        await prisma.activityLog.create({
          data: {
            type: "STOCK",
            action: "Stock",
            details: `Received ${totalIn} units of ${name}.`,
            userId: session.user.id,
          },
        });
      }
    } catch (activityError) {
      // Activity logging must not cause a successful
      // inventory transaction to fail.
      console.error(
        "[Klaro Stock] Failed to save activity:",
        activityError
      );
    }

    return NextResponse.json(
      {
        message: "Medicine delivery recorded successfully.",
        medicine: result,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Add medicine delivery error:", error);

    return NextResponse.json(
      { message: "Failed to record medicine delivery." },
      { status: 500 }
    );
  }
}
