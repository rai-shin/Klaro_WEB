
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";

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

    const accounts = await prisma.account.findMany({
      where: {
        userId: session.user.id,
      },
      select: {
        providerId: true,
      },
    });

    return NextResponse.json({
      googleLinked: accounts.some(
        (account) => account.providerId === "google"
      ),
      credentialLinked: accounts.some(
        (account) => account.providerId === "credential"
      ),
    });
  } catch (error) {
    console.error("Get profile status error:", error);

    return NextResponse.json(
      { message: "Failed to load account status." },
      { status: 500 }
    );
  }
}
