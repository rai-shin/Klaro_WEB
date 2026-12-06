
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getCurrentSession() {
  const requestHeaders = await headers();

  const session = await auth.api.getSession({
    headers: requestHeaders,
  });

  if (!session) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      isActive: true,
    },
  });

  if (!user?.isActive) {
    return null;
  }

  return session;
}

export async function requireSession() {
  const session = await getCurrentSession();

  if (!session) {
    redirect("/auth");
  }

  return session;
}

export async function requireApiSession() {
  const session = await getCurrentSession();

  if (!session) {
    return Response.json(
      { error: "Unauthorized. Please log in or wait for account approval." },
      { status: 401 }
    );
  }

  return null;
}

export async function requireAdmin() {
  const session = await getCurrentSession();

  if (!session) {
    redirect("/auth");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
    },
  });

  if (user?.role !== "ADMIN") {
    redirect("/auth?error=unauthorized");
  }

  return session;
}

export async function requireApiAdmin() {
  const session = await getCurrentSession();

  if (!session) {
    return Response.json(
      { error: "Unauthorized. Please log in or wait for account approval." },
      { status: 401 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
    },
  });

  if (user?.role !== "ADMIN") {
    return Response.json(
      { error: "Forbidden. Administrator access is required." },
      { status: 403 }
    );
  }

  return null;
}
