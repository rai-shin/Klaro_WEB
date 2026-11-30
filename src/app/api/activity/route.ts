
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";

const allowedTypes = ["OCR", "STOCK", "ARCHIVE", "EXPORT"] as const;

type ActivityFilter = (typeof allowedTypes)[number] | "ALL";

export async function GET(request: NextRequest) {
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

    const requestedType =
      request.nextUrl.searchParams.get("type") || "ALL";

    if (
      requestedType !== "ALL" &&
      !allowedTypes.includes(requestedType as (typeof allowedTypes)[number])
    ) {
      return NextResponse.json(
        { message: "Invalid activity filter." },
        { status: 400 }
      );
    }

    const type = requestedType as ActivityFilter;

    const activities = await prisma.activityLog.findMany({
      where: {
        userId: session.user.id,
        ...(type === "ALL"
          ? {}
          : type === "ARCHIVE"
            ? {
                type: {
                  in: ["ARCHIVE", "PATIENT", "FOLDER"],
                },
              }
            : { type }),
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 100,
      select: {
        id: true,
        type: true,
        action: true,
        details: true,
        entityType: true,
        entityId: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      activities,
    });
  } catch (error) {
    console.error("Get activity history error:", error);

    return NextResponse.json(
      { message: "Failed to load activity history." },
      { status: 500 }
    );
  }
}
