import { NextResponse } from "next/server";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const authError = await requireApiSession();

  if (authError) {
    return authError;
  }

  try {
    const body = await request.json();
    const { format, resource } = body;

    if (format !== "Excel" && format !== "PDF") {
      return NextResponse.json(
        { error: "Invalid export format." },
        { status: 400 }
      );
    }

    if (
      resource !== "Patient list" &&
      resource !== "Report"
    ) {
      return NextResponse.json(
        { error: "Invalid export resource." },
        { status: 400 }
      );
    }

    const session = await getCurrentSession();

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    await prisma.activityLog.create({
      data: {
        type: "EXPORT",
        action: "Export",
        details: `${resource} exported as ${format}.`,
        userId: session.user.id,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Klaro Export] Failed to log export:", error);

    return NextResponse.json(
      { error: "Failed to save export activity." },
      { status: 500 }
    );
  }
}