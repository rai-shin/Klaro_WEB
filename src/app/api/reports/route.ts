
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth-guard";
import { MEDICINE_DICTIONARY } from "@/lib/medicine-dictionary";

type ReportPeriod = "today" | "week" | "month";

const OTHER_PATIENT_TYPES = [
  { value: "VISITOR", label: "Visitor" },
  { value: "STAFF", label: "Staff" },
  { value: "FACULTY", label: "Faculty" },
] as const;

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
      otherPatients,
      archivedPatients,
      newPatients,
      patientsByProgram,
      patientsByYearLevel,
      patientsByGender,
      patientsByType,
      patientsWithDocuments,
      totalVisits,
      visitsByComplaint,
      visitsByDate,
      visitRecords,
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
        where: {
          isArchived: false,
          patientType: "Others",
        },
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

      // BREAKDOWN OF NON-STUDENT PATIENTS BY CATEGORY
      prisma.patient.groupBy({
        by: ["otherPatientType"],
        where: {
          isArchived: false,
          patientType: "Others",
          otherPatientType: {
            not: null,
          },
        },
        _count: { id: true },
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

      // VISIT DATA FOR ANALYTICS
      // Patient type is read from the visitation record itself,
      // not from the patient's current profile.
      prisma.visitationLog.findMany({
        where: {
          visitDate: dateFilter,
        },
        orderBy: [
          { visitDate: "desc" },
          { timeIn: "desc" },
        ],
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

    const informedYes = (value: string | null | undefined) =>
      value?.trim().toLowerCase() === "yes";

    const adviserInformedCount = visitRecords.filter((visit) =>
      informedYes(visit.adviserInformed)
    ).length;

    const guardianInformedCount = visitRecords.filter((visit) =>
      informedYes(visit.guardianInformed)
    ).length;

    const visitPercentage = (count: number) =>
      visitRecords.length > 0
        ? Number(
            ((count / visitRecords.length) * 100).toFixed(2)
          )
        : 0;

    // MEDICINES GIVEN DURING VISITS
    const medicinesGiven = visitRecords.reduce<
      { medicine: string; quantity: number; visits: number }[]
    >((result, visit) => {
      const medicine = visit.medicineGiven?.trim();

      if (!medicine) return result;

      // Quantity is stored as String in the Prisma schema.
      const quantity = Number.parseFloat(visit.quantity || "") || 0;

      const existing = result.find(
        (item) =>
          item.medicine.toLowerCase() === medicine.toLowerCase()
      );

      if (existing) {
        existing.quantity += quantity;
        existing.visits += 1;
      } else {
        result.push({
          medicine,
          quantity,
          visits: 1,
        });
      }

      return result;
    }, []).sort((a, b) => b.quantity - a.quantity);

    // VISITS BY PATIENT TYPE
    // Use the patient-type snapshot saved with each visitation record.
    const studentVisitCount = visitRecords.filter(
      (visit) => visit.patientType === "Student"
    ).length;

    const othersByType = OTHER_PATIENT_TYPES.map((type) => ({
      patientType: type.label,
      count: visitRecords.filter(
        (visit) =>
          visit.patientType === "Others" &&
          visit.otherPatientType === type.value
      ).length,
    }));

    // Count all Others visits, including records without a subtype.
    const totalOthersVisits = visitRecords.filter(
      (visit) => visit.patientType === "Others"
    ).length;

    // MEDICINE REPORT
    // Total medicine types are based on the dictionary, not database records.
    const totalMedicines = MEDICINE_DICTIONARY.length;

    // Normalize database medicine names for matching.
    const medicinesWithStockSet = new Set(
      medicines
        .filter((medicine) =>
          medicine.batches.some((batch) => batch.remaining > 0)
        )
        .map((medicine) => medicine.name.trim().toLowerCase())
    );

    // Count only dictionary medicines that have available stock.
    const medicinesWithStock = MEDICINE_DICTIONARY.filter(
      (medicineName) =>
        medicinesWithStockSet.has(medicineName.trim().toLowerCase())
    ).length;

    // Remaining dictionary medicines without available stock.
    const medicinesWithoutStock =
      totalMedicines - medicinesWithStock;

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
        others: otherPatients,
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

        byType: OTHER_PATIENT_TYPES.map((type) => {
          const matchingType = patientsByType.find(
            (item) => item.otherPatientType === type.value
          );

          return {
            patientType: type.label,
            count: matchingType?._count.id ?? 0,
          };
        }),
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

        medicinesGiven,

        informed: {
          adviser: {
            count: adviserInformedCount,
            percentage: visitPercentage(adviserInformedCount),
          },
          guardian: {
            count: guardianInformedCount,
            percentage: visitPercentage(guardianInformedCount),
          },
        },

        byPatientType: {
          student: studentVisitCount,
          others: {
            total: totalOthersVisits,
            breakdown: othersByType,
          },
        },
      },

      medicine: {
        totalMedicines,
        medicinesWithStock,
        medicinesWithoutStock,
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
