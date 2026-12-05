
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth-guard";

type ReportPeriod = "today" | "week" | "month";

function getDateRange(period: ReportPeriod) {
  const now = new Date();
  const start = new Date(now);

  if (period === "today") {
    start.setHours(0, 0, 0, 0);
  } else if (period === "week") {
    const day = start.getDay();
    const daysSinceMonday = (day + 6) % 7;

    start.setDate(start.getDate() - daysSinceMonday);
    start.setHours(0, 0, 0, 0);
  } else {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
  }

  return { start, end: now };
}

export async function GET(request: NextRequest) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const requestedPeriod =
      request.nextUrl.searchParams.get("period") || "month";

    if (!["today", "week", "month"].includes(requestedPeriod)) {
      return NextResponse.json(
        { message: "Invalid report period." },
        { status: 400 }
      );
    }

    const period = requestedPeriod as ReportPeriod;
    const { start, end } = getDateRange(period);

    const dateFilter = {
      gte: start,
      lte: end,
    };

    const [
      activePatients,
      archivedPatients,
      newPatients,
      patientsByProgram,
      patientsByYearLevel,
      patientsByGender,
      patientsWithDocuments,
      totalVisits,
      visitsByComplaint,
      visitsByDate,
      medicines,
      dispensedTransactions,
      lowStockBatches,
      expiringBatches,
      activeDocuments,
      processedDocuments,
      averageConfidence,
      ocrStatusCounts,
      ocrMethods,
    ] = await Promise.all([
      // PATIENTS
      prisma.patient.count({
        where: { isArchived: false },
      }),

      prisma.patient.count({
        where: { isArchived: true },
      }),

      prisma.patient.count({
        where: {
          isArchived: false,
          createdAt: dateFilter,
        },
      }),

      prisma.patient.groupBy({
        by: ["program"],
        where: { isArchived: false },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
      }),

      prisma.patient.groupBy({
        by: ["grade"],
        where: { isArchived: false },
        _count: { id: true },
        orderBy: { grade: "asc" },
      }),

      prisma.patient.groupBy({
        by: ["sex"],
        where: { isArchived: false },
        _count: { id: true },
        orderBy: { sex: "asc" },
      }),

      prisma.patient.count({
        where: {
          isArchived: false,
          documents: {
            some: { isArchived: false },
          },
        },
      }),

      // VISITS
      prisma.visitationLog.count({
        where: { visitDate: dateFilter },
      }),

      prisma.visitationLog.groupBy({
        by: ["complaint"],
        where: {
          visitDate: dateFilter,
          complaint: { not: null },
        },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
      }),

      prisma.visitationLog.groupBy({
        by: ["visitDate"],
        where: { visitDate: dateFilter },
        _count: { id: true },
        orderBy: { visitDate: "asc" },
      }),

      // MEDICINE
      prisma.medicine.findMany({
        include: {
          batches: true,
        },
        orderBy: { name: "asc" },
      }),

      prisma.medicineTransaction.findMany({
        where: {
          type: "DISPENSED",
          createdAt: dateFilter,
        },
        include: {
          batch: {
            include: {
              medicine: true,
            },
          },
        },
      }),

      prisma.medicineBatch.findMany({
        where: {
          remaining: { gt: 0, lte: 50 },
          OR: [{ expirationDate: { gte: new Date() } }],
        },
        include: {
          medicine: true,
        },
      }),

      prisma.medicineBatch.findMany({
        where: {
          remaining: { gt: 0 },
          expirationDate: {
            gte: new Date(),
            lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        },
        include: {
          medicine: true,
        },
      }),

      // OCR
      prisma.document.findMany({
        where: {
          isArchived: false,
          ocrResult: {
            is: {
              createdAt: dateFilter,
            },
          },
        },
        include: { ocrResult: true },
        orderBy: { createdAt: "desc" },
      }),

      prisma.document.count({
        where: {
          isArchived: false,
          ocrResult: {
            is: {
              createdAt: dateFilter,
            },
          },
        },
      }),

      prisma.oCRResult.aggregate({
        where: {
          createdAt: dateFilter,
          document: { isArchived: false },
          confidence: { not: null },
        },
        _avg: { confidence: true },
      }),

      prisma.oCRResult.groupBy({
        by: ["status"],
        where: {
          createdAt: dateFilter,
          document: { isArchived: false },
        },
        _count: { id: true },
      }),

      prisma.oCRResult.groupBy({
        by: ["processingMethod"],
        where: {
          createdAt: dateFilter,
          document: { isArchived: false },
        },
        _count: { id: true },
      }),
    ]);

    // PATIENT REPORT
    const totalPatientsWithRecords = patientsWithDocuments;
    const totalActivePatients = activePatients;

    // VISIT REPORT
    const totalDays = Math.max(
      1,
      Math.ceil((end.getTime() - start.getTime()) / 86400000)
    );

    // MEDICINE REPORT
    const totalMedicines = medicines.length;

    const totalRemainingStock = medicines.reduce(
      (sum, medicine) =>
        sum +
        medicine.batches.reduce(
          (batchSum, batch) => batchSum + batch.remaining,
          0
        ),
      0
    );

    const totalDispensed = dispensedTransactions.reduce(
      (sum, transaction) => sum + transaction.quantity,
      0
    );

    const medicineUsage = dispensedTransactions.reduce<
      { medicine: string; quantity: number }[]
    >((result, transaction) => {
      const name = transaction.batch.medicine.name;
      const existing = result.find((item) => item.medicine === name);

      if (existing) {
        existing.quantity += transaction.quantity;
      } else {
        result.push({
          medicine: name,
          quantity: transaction.quantity,
        });
      }

      return result;
    }, []);

    // OCR REPORT
    const documentsWithOcr = activeDocuments.filter(
      (document) => document.ocrResult !== null
    );

    const changedDocuments = documentsWithOcr.filter(
      (document) =>
        document.ocrResult!.originalText.trim() !==
        document.ocrResult!.correctedText.trim()
    ).length;

    const unchangedDocuments =
      documentsWithOcr.length - changedDocuments;

    return NextResponse.json({
      period,
      dateRange: {
        start,
        end,
      },

      patients: {
        total: totalActivePatients,
        archived: archivedPatients,
        newlyRegistered: newPatients,
        withDocuments: totalPatientsWithRecords,
        withoutDocuments: Math.max(
          0,
          totalActivePatients - totalPatientsWithRecords
        ),

        byProgram: patientsByProgram.map((item) => ({
          program: item.program || "Unspecified",
          count: item._count.id,
        })),

        byYearLevel: patientsByYearLevel.reduce<
          { yearLevel: string; count: number }[]
        >((result, item) => {
          const grade = (item.grade || "").trim().toLowerCase();

          const yearLevelMap: Record<string, string> = {
            "1st year": "1st Year",
            "first year": "1st Year",
            "1": "1st Year",
            "2nd year": "2nd Year",
            "second year": "2nd Year",
            "2": "2nd Year",
            "3rd year": "3rd Year",
            "third year": "3rd Year",
            "3": "3rd Year",
            "4th year": "4th Year",
            "fourth year": "4th Year",
            "4": "4th Year",
          };

          const yearLevel = yearLevelMap[grade];

          if (!yearLevel) return result;

          const existing = result.find(
            (entry) => entry.yearLevel === yearLevel
          );

          if (existing) {
            existing.count += item._count.id;
          } else {
            result.push({
              yearLevel,
              count: item._count.id,
            });
          }

          return result;
        }, []).sort((a, b) =>
          a.yearLevel.localeCompare(b.yearLevel)
        ),

        byGender: patientsByGender.map((item) => ({
          gender: item.sex || "Unspecified",
          count: item._count.id,
        })),
      },

      visits: {
        total: totalVisits,
        dailyAverage: Number(
          (totalVisits / totalDays).toFixed(2)
        ),
        byComplaint: visitsByComplaint.map((item) => ({
          complaint: item.complaint || "Unspecified",
          count: item._count.id,
        })),
        byDate: visitsByDate.map((item) => ({
          date: item.visitDate,
          count: item._count.id,
        })),
      },

      medicine: {
        totalMedicines,
        totalRemainingStock,
        totalDispensed,
        lowStockBatches: lowStockBatches.length,
        expiringBatches: expiringBatches.length,
        usage: medicineUsage.sort(
          (a, b) => b.quantity - a.quantity
        ),
      },

      ocr: {
        totalProcessed: processedDocuments,
        averageConfidence: Number(
          (averageConfidence._avg.confidence || 0).toFixed(2)
        ),
        changedDocuments,
        unchangedDocuments,
        statusBreakdown: ocrStatusCounts.map((item) => ({
          status: item.status,
          count: item._count.id,
        })),
        processingMethods: ocrMethods.map((item) => ({
          method: item.processingMethod || "Unspecified",
          count: item._count.id,
        })),
      },
    });
  } catch (error) {
    console.error("Get reports error:", error);

    return NextResponse.json(
      { message: "Failed to generate reports." },
      { status: 500 }
    );
  }
}
