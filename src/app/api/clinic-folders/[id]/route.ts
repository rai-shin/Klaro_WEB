
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// PATCH /api/clinic-folders/[id]
//
// Supported operations:
// Rename:  { "name": "New Folder Name" }
// Move:    { "parentFolderId": 2 }
// Move to root: { "parentFolderId": null }
// Archive: { "isArchived": true }
// Restore: { "isArchived": false }

export async function PATCH(
  request: Request,
  context: RouteContext
) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const { id } = await context.params;
    const folderId = Number(id);

    if (!Number.isSafeInteger(folderId) || folderId <= 0) {
      return NextResponse.json(
        { message: "Invalid folder ID." },
        { status: 400 }
      );
    }

    const body = await request.json();

    const hasName = Object.prototype.hasOwnProperty.call(
      body,
      "name"
    );

    const hasParentFolderId =
      Object.prototype.hasOwnProperty.call(
        body,
        "parentFolderId"
      );

    const hasArchiveStatus =
      Object.prototype.hasOwnProperty.call(
        body,
        "isArchived"
      );

    if (!hasName && !hasParentFolderId && !hasArchiveStatus) {
      return NextResponse.json(
        { message: "No folder changes were provided." },
        { status: 400 }
      );
    }

    const folder = await prisma.clinicFolder.findUnique({
      where: { id: folderId },
    });

    if (!folder) {
      return NextResponse.json(
        { message: "Folder not found." },
        { status: 404 }
      );
    }

    // Validate folder name.
    let newName: string | undefined;

    if (hasName) {
      if (
        typeof body.name !== "string" ||
        !body.name.trim()
      ) {
        return NextResponse.json(
          { message: "Folder name is required." },
          { status: 400 }
        );
      }

      newName = body.name.trim();

      if (newName!.length > 100) {
        return NextResponse.json(
          {
            message: "Folder name cannot exceed 100 characters.",
          },
          { status: 400 }
        );
      }
    }

    // Validate archive status.
    if (
      hasArchiveStatus &&
      typeof body.isArchived !== "boolean"
    ) {
      return NextResponse.json(
        { message: "Invalid archive status." },
        { status: 400 }
      );
    }

    // Prevent moving an archived folder.
    if (
      folder.isArchived &&
      hasParentFolderId
    ) {
      return NextResponse.json(
        {
          message: "Restore the folder before moving it.",
        },
        { status: 400 }
      );
    }

    // Prevent moving a folder into an archived parent
    // or any descendant of the folder itself.
    if (hasParentFolderId) {
      let newParentId: number | null = null;

      if (body.parentFolderId !== null) {
        newParentId = Number(body.parentFolderId);

        if (
          !Number.isSafeInteger(newParentId) ||
          newParentId <= 0
        ) {
          return NextResponse.json(
            { message: "Invalid parent folder ID." },
            { status: 400 }
          );
        }

        if (newParentId === folderId) {
          return NextResponse.json(
            {
              message: "A folder cannot be moved into itself.",
            },
            { status: 400 }
          );
        }

        const newParent = await prisma.clinicFolder.findUnique({
          where: { id: newParentId },
        });

        if (!newParent) {
          return NextResponse.json(
            { message: "Destination folder not found." },
            { status: 404 }
          );
        }

        // Check destination and its ancestors.
        let currentParentId: number | null = newParentId;
        const visited = new Set<number>();

        while (currentParentId !== null) {
          if (currentParentId === folderId) {
            return NextResponse.json(
              {
                message:
                  "A folder cannot be moved into one of its descendants.",
              },
              { status: 400 }
            );
          }

          if (visited.has(currentParentId)) {
            return NextResponse.json(
              {
                message: "Invalid folder hierarchy detected.",
              },
              { status: 400 }
            );
          }

          visited.add(currentParentId);

          const currentParent: {
            id: number;
            parentFolderId: number | null;
            isArchived: boolean;
          } | null = await prisma.clinicFolder.findUnique({
            where: { id: currentParentId },
            select: {
              id: true,
              parentFolderId: true,
              isArchived: true,
            },
          });

          if (!currentParent) {
            return NextResponse.json(
              { message: "Invalid folder hierarchy." },
              { status: 400 }
            );
          }

          if (currentParent.isArchived) {
            return NextResponse.json(
              {
                message:
                  "Cannot move a folder into an archived folder or its descendants.",
              },
              { status: 400 }
            );
          }

          currentParentId = currentParent.parentFolderId;
        }
      }
    }

    // Prepare folder updates.
    const updateData: {
      name?: string;
      parentFolderId?: number | null;
      isArchived?: boolean;
      archivedAt?: Date | null;
    } = {};

    if (hasName) {
      updateData.name = newName;
    }

    if (hasParentFolderId) {
      updateData.parentFolderId = body.parentFolderId === null
        ? null
        : Number(body.parentFolderId);
    }

    if (hasArchiveStatus) {
      updateData.isArchived = body.isArchived;
      updateData.archivedAt = body.isArchived
        ? new Date()
        : null;
    }

    const updatedFolder = await prisma.clinicFolder.update({
      where: { id: folderId },
      data: updateData,
    });

    // ----------------------------------------------
    // SAVE FOLDER ARCHIVE ACTIVITY
    // ----------------------------------------------

    const isNewlyArchived =
      hasArchiveStatus &&
      body.isArchived === true &&
      !folder.isArchived;

    if (isNewlyArchived) {
      try {
        const session = await getCurrentSession();

        if (session) {
          await prisma.activityLog.create({
            data: {
              type: "ARCHIVE",
              action: "Archive",
              details: "Archived a clinic folder.",
              entityType: "FOLDER",
              entityId: String(updatedFolder.id),
              userId: session.user.id,
            },
          });
        }
      } catch (activityError) {
        // Activity logging must not cause a successful
        // folder archive operation to fail.
        console.error(
          "[Klaro Archive] Failed to save folder archive activity:",
          activityError
        );
      }
    }

    return NextResponse.json(
      {
        message: "Clinic folder updated successfully.",
        folder: updatedFolder,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Update clinic folder error:", error);

    return NextResponse.json(
      { message: "Failed to update clinic folder." },
      { status: 500 }
    );
  }
}
