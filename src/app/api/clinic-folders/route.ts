
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth-guard";

// GET /api/clinic-folders
// GET /api/clinic-folders?parentFolderId=1
// GET /api/clinic-folders?includeArchived=true

// Checks whether a folder or any of its parent folders is archived.
async function hasArchivedAncestor(folderId: number) {
  let currentFolderId: number | null = folderId;
  const visited = new Set<number>();

  while (currentFolderId !== null) {
    if (visited.has(currentFolderId)) {
      return true;
    }

    visited.add(currentFolderId);

    const folder: {
      id: number;
      parentFolderId: number | null;
      isArchived: boolean;
    } | null = await prisma.clinicFolder.findUnique({
      where: { id: currentFolderId },
      select: {
        id: true,
        parentFolderId: true,
        isArchived: true,
      },
    });

    if (!folder || folder.isArchived) {
      return true;
    }

    currentFolderId = folder.parentFolderId;
  }

  return false;
}

export async function GET(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);

    const parentFolderValue = searchParams.get("parentFolderId");
    const includeArchived =
      searchParams.get("includeArchived") === "true";
    const search = searchParams.get("search")?.trim() ?? "";

    let parentFolderId: number | null = null;

    if (parentFolderValue !== null) {
      parentFolderId = Number(parentFolderValue);

      if (
        !Number.isSafeInteger(parentFolderId) ||
        parentFolderId <= 0
      ) {
        return NextResponse.json(
          { message: "Invalid parent folder ID." },
          { status: 400 }
        );
      }

      const parentFolder = await prisma.clinicFolder.findUnique({
        where: { id: parentFolderId },
        select: {
          id: true,
          name: true,
          parentFolderId: true,
          isArchived: true,
        },
      });

      if (!parentFolder) {
        return NextResponse.json(
          { message: "Parent folder not found." },
          { status: 404 }
        );
      }

      if (
        !includeArchived &&
        await hasArchivedAncestor(parentFolderId)
      ) {
        return NextResponse.json(
          {
            message:
              "This folder or one of its parent folders is archived.",
          },
          { status: 400 }
        );
      }
    }

    const [folderResults, documents] = await Promise.all([
    prisma.clinicFolder.findMany({
      where: search
        ? {
            isArchived: false,
            name: {
              contains: search,
              mode: "insensitive",
            },
          }
        : {
            parentFolderId,
            isArchived: includeArchived,
          },
      include: {
        _count: {
          select: {
            documents: true,
          },
        },
      },
      orderBy: {
        name: "asc",
      },
    }),

    search
      ? Promise.resolve([])
      : prisma.document.findMany({
          where: {
            folderId: parentFolderId,
            isArchived: includeArchived,
          },
          include: {
            ocrResult: true,
          },
          orderBy: {
            createdAt: "desc",
          },
        }),
  ]);

  const folders = search
    ? (
        await Promise.all(
          folderResults.map(async (folder) => ({
            folder,
            hasArchivedParent: await hasArchivedAncestor(folder.id),
          }))
        )
      )
        .filter((item) => !item.hasArchivedParent)
        .map((item) => item.folder)
    : folderResults;

    return NextResponse.json(
      {
        parentFolderId,
        folders,
        documents,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Get clinic folders error:", error);

    return NextResponse.json(
      { message: "Failed to fetch clinic folders." },
      { status: 500 }
    );
  }
}

// POST /api/clinic-folders
// Creates a root folder or a nested folder.

export async function POST(request: Request) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const body = await request.json();

    const { name, parentFolderId } = body;

    if (
      typeof name !== "string" ||
      !name.trim()
    ) {
      return NextResponse.json(
        { message: "Folder name is required." },
        { status: 400 }
      );
    }

    const folderName = name.trim();

    if (folderName.length > 100) {
      return NextResponse.json(
        { message: "Folder name cannot exceed 100 characters." },
        { status: 400 }
      );
    }

    let parentId: number | null = null;

    if (parentFolderId !== undefined && parentFolderId !== null) {
      parentId = Number(parentFolderId);

      if (
        !Number.isSafeInteger(parentId) ||
        parentId <= 0
      ) {
        return NextResponse.json(
          { message: "Invalid parent folder ID." },
          { status: 400 }
        );
      }

      const parentFolder = await prisma.clinicFolder.findUnique({
        where: { id: parentId },
        select: {
          id: true,
          isArchived: true,
        },
      });

      if (!parentFolder) {
        return NextResponse.json(
          { message: "Parent folder not found." },
          { status: 404 }
        );
      }

      if (await hasArchivedAncestor(parentId)) {
        return NextResponse.json(
          {
            message:
              "Cannot create a folder inside an archived folder or its descendants.",
          },
          { status: 400 }
        );
      }
    }

    const folder = await prisma.clinicFolder.create({
      data: {
        name: folderName,
        parentFolderId: parentId,
      },
    });

    return NextResponse.json(
      {
        message: "Clinic folder created successfully.",
        folder,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create clinic folder error:", error);

    return NextResponse.json(
      { message: "Failed to create clinic folder." },
      { status: 500 }
    );
  }
}
