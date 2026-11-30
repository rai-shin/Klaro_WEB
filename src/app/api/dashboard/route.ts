
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";

const TIME_ZONE = "Asia/Manila";
const DAY_MS = 24 * 60 * 60 * 1000;

function getManilaDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

// VisitationLog.visitDate is stored as UTC midnight.
function getUtcDate(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day));
}

function getManilaTodayAsUtcDate() {
  const { year, month, day } = getManilaDateParts();
  return getUtcDate(year, month, day);
}

function formatRelativeTime(date: Date) {
  const difference = Math.max(
    0,
    Date.now() - date.getTime()
  );

  const minutes = Math.floor(difference / 60000);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);

  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);

  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
  });
}

export async function GET() {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const session = await getCurrentSession();

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const today = getManilaTodayAsUtcDate();
    const tomorrow = new Date(today.getTime() + DAY_MS);

    const sevenDaysAgo = new Date(
      today.getTime() - 6 * DAY_MS
    );

    const { year, month } = getManilaDateParts();

    const monthStart = getUtcDate(year, month, 1);
    const nextMonthStart =
      month === 12
        ? getUtcDate(year + 1, 1, 1)
        : getUtcDate(year, month + 1, 1);

    const now = new Date();
    const thirtyDaysFromNow = new Date(
      now.getTime() + 30 * DAY_MS
    );

    const [
      totalPatients,
      visitsToday,
      weeklyVisits,
      monthlyComplaints,
      processedDocuments,
      ocrWords,
      medicines,
      recentActivities,
      recentVisits,
    ] = await Promise.all([
      // ACTIVE PATIENTS
      prisma.patient.count({
        where: {
          isArchived: false,
        },
      }),

      // VISITS TODAY
      prisma.visitationLog.count({
        where: {
          visitDate: {
            gte: today,
            lt: tomorrow,
          },
        },
      }),

      // DAILY VISITS FOR THE LAST SEVEN DAYS
      prisma.visitationLog.groupBy({
        by: ["visitDate"],
        where: {
          visitDate: {
            gte: sevenDaysAgo,
            lt: tomorrow,
          },
        },
        _count: {
          id: true,
        },
        orderBy: {
          visitDate: "asc",
        },
      }),

      // TOP COMPLAINTS THIS MONTH
      prisma.visitationLog.groupBy({
        by: ["complaint"],
        where: {
          visitDate: {
            gte: monthStart,
            lt: nextMonthStart,
          },
          complaint: {
            not: null,
          },
        },
        _count: {
          id: true,
        },
        orderBy: {
          _count: {
            id: "desc",
          },
        },
        take: 5,
      }),

      // OCR-PROCESSED ACTIVE DOCUMENTS
      prisma.document.count({
        where: {
          isArchived: false,
          ocrResult: {
            isNot: null,
          },
        },
      }),

      // ACTUAL SAVED OCR WORD REVIEW DATA
      prisma.oCRWord.findMany({
        where: {
          ocrResult: {
            document: {
              isArchived: false,
            },
          },
        },
        select: {
          confidence: true,
          isFlagged: true,
          suggestedWord: true,
          reviewDecision: true,
        },
      }),

      // MEDICINES AND THEIR INVENTORY BATCHES
      prisma.medicine.findMany({
        include: {
          batches: true,
        },
        orderBy: {
          name: "asc",
        },
      }),

      // RECENT ACTIVITY FOR THE SIGNED-IN USER
      prisma.activityLog.findMany({
        where: {
          userId: session.user.id,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 5,
        select: {
          id: true,
          type: true,
          action: true,
          details: true,
          createdAt: true,
        },
      }),

      // RECENT VISITATION LOGS
      prisma.visitationLog.findMany({
        orderBy: [
          { visitDate: "desc" },
          { createdAt: "desc" },
        ],
        take: 5,
        include: {
          patient: {
            select: {
              firstName: true,
              middleName: true,
              lastName: true,
              program: true,
              grade: true,
              section: true,
            },
          },
        },
      }),
    ]);

    // ----------------------------------------
    // WEEKLY VISITS
    // ----------------------------------------

    const visitCounts = new Map(
      weeklyVisits.map((item) => [
        item.visitDate.toISOString().slice(0, 10),
        item._count.id,
      ])
    );

    const clinicVisits = Array.from(
      { length: 7 },
      (_, index) => {
        const date = new Date(
          sevenDaysAgo.getTime() + index * DAY_MS
        );

        const dateKey = date.toISOString().slice(0, 10);

        return {
          date: dateKey,
          day: date.toLocaleDateString("en-PH", {
            timeZone: "UTC",
            weekday: "short",
          }),
          visits: visitCounts.get(dateKey) ?? 0,
        };
      }
    );

    const weeklyVisitTotal = clinicVisits.reduce(
      (sum, item) => sum + item.visits,
      0
    );

    // ----------------------------------------
    // TOP COMPLAINTS
    // ----------------------------------------

    const topComplaints = monthlyComplaints.map((item) => ({
      complaint: item.complaint?.trim() || "Unspecified",
      count: item._count.id,
    }));

    // ----------------------------------------
    // OCR REVIEW STATISTICS
    // ----------------------------------------

    const ocrReview = {
      accepted: 0,
      ignored: 0,
      pending: 0,
      suggested: 0,
      flagged: 0,
      totalWords: ocrWords.length,
      highConfidence: 0,
      moderateConfidence: 0,
      lowConfidence: 0,
    };

    for (const word of ocrWords) {
      const decision = word.reviewDecision.toUpperCase();

      if (decision === "ACCEPTED") {
        ocrReview.accepted++;
      } else if (decision === "IGNORED") {
        ocrReview.ignored++;
      } else {
        ocrReview.pending++;
      }

      if (word.suggestedWord?.trim()) {
        ocrReview.suggested++;
      }

      if (word.isFlagged) {
        ocrReview.flagged++;
      }

      if (word.confidence >= 90) {
        ocrReview.highConfidence++;
      } else if (word.confidence >= 70) {
        ocrReview.moderateConfidence++;
      } else {
        ocrReview.lowConfidence++;
      }
    }

    
    // MEDICINE ALERTS
    const MINIMUM_STOCK_THRESHOLD = 50;

    const medicineAlerts: {
      id: number;
      medicine: string;
      type: "expiry" | "expired" | "out-of-stock" | "low-stock";
      badge: string;
      description: string;
    }[] = [];

    for (const medicine of medicines) {
      const usableBatches = medicine.batches.filter(
        (batch) =>
          batch.remaining > 0 &&
          batch.expirationDate >= now
      );

      // Total usable stock across all non-expired batches
      const usableStock = usableBatches.reduce(
        (sum, batch) => sum + batch.remaining,
        0
      );

      // Remaining units in expired batches
      const expiredStock = medicine.batches.reduce(
        (sum, batch) =>
          batch.expirationDate < now && batch.remaining > 0
            ? sum + batch.remaining
            : sum,
        0
      );

      // Usable batches expiring within the next 30 days
      const expiringBatches = usableBatches.filter(
        (batch) =>
          batch.expirationDate <= thirtyDaysFromNow
      );

      if (usableStock === 0) {
        medicineAlerts.push({
          id: medicine.id,
          medicine: medicine.name,
          type: "out-of-stock",
          badge: "Out of stock",
          description: "No usable stock available",
        });
      } else if (expiredStock > 0) {
        medicineAlerts.push({
          id: medicine.id,
          medicine: medicine.name,
          type: "expired",
          badge: "Expired stock",
          description: `${expiredStock} expired unit(s) remaining`,
        });
      } else if (usableStock <= MINIMUM_STOCK_THRESHOLD) {
        medicineAlerts.push({
          id: medicine.id,
          medicine: medicine.name,
          type: "low-stock",
          badge: "Low stock",
          description: `${usableStock} usable unit(s) remaining · Restock threshold: ${MINIMUM_STOCK_THRESHOLD}`,
        });
      } else if (expiringBatches.length > 0) {
        medicineAlerts.push({
          id: medicine.id,
          medicine: medicine.name,
          type: "expiry",
          badge: "Expiring soon",
          description: `${expiringBatches.length} batch(es) expire within 30 days`,
        });
      }
    }

    // ----------------------------------------
    // RECENT ACTIVITY
    // ----------------------------------------

    const recentActivityData = recentActivities.map(
      (activity) => ({
        id: activity.id,
        description:
          `${activity.action}: ${activity.details}`,
        time: formatRelativeTime(activity.createdAt),
        type: activity.type,
      })
    );

    // ----------------------------------------
    // RECENT VISITS
    // ----------------------------------------

    const recentVisitsData = recentVisits.map((visit) => {
      const patientName = visit.patient
        ? [
            visit.patient.firstName,
            visit.patient.middleName,
            visit.patient.lastName,
          ]
            .filter(Boolean)
            .join(" ")
        : visit.visitorName || "Unregistered visitor";

      const program =
        visit.courseYearBlock ||
        visit.patient?.program ||
        [
          visit.patient?.grade,
          visit.patient?.section,
        ]
          .filter(Boolean)
          .join(" ") ||
        "—";

      return {
        id: visit.id,
        time: visit.timeIn,
        patient: patientName,
        program,
        complaint: visit.complaint || "—",
        medicine: visit.medicineGiven || "—",
        source: visit.patient
          ? "Registered Patient"
          : "Unregistered Visitor",
      };
    });

    // ----------------------------------------
    // RESPONSE
    // ----------------------------------------

    return NextResponse.json({
      summary: {
        totalPatients,
        visitsToday,
        medicineAlerts: medicineAlerts.length,
        processedDocuments,
      },

      clinicVisits: {
        days: clinicVisits,
        total: weeklyVisitTotal,
      },

      topComplaints,

      ocrReview,

      medicineAlerts,

      recentActivity: recentActivityData,

      recentVisits: recentVisitsData,
    });
  } catch (error) {
    console.error("Get dashboard data error:", error);

    return NextResponse.json(
      { message: "Failed to load dashboard data." },
      { status: 500 }
    );
  }
}
