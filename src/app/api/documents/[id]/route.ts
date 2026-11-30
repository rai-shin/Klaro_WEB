
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// PATCH /api/documents/[id]
//
// Supported operations:
// Move:    { "folderId": 2 }
// Move to root: { "folderId": null }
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
    const documentId = Number(id);

    if (
      !Number.isSafeInteger(documentId) ||
      documentId <= 0
    ) {
      return NextResponse.json(
        { message: "Invalid document ID." },
        { status: 400 }
      );
    }

    const body = await request.json();

    const hasFolderId = Object.prototype.hasOwnProperty.call(
      body,
      "folderId"
    );

    const hasArchiveStatus =
      Object.prototype.hasOwnProperty.call(
        body,
        "isArchived"
      );

    if (!hasFolderId && !hasArchiveStatus) {
      return NextResponse.json(
        { message: "No document changes were provided." },
        { status: 400 }
      );
    }

    const document = await prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      return NextResponse.json(
        { message: "Document not found." },
        { status: 404 }
      );
    }

    if (
      hasArchiveStatus &&
      typeof body.isArchived !== "boolean"
    ) {
      return NextResponse.json(
        { message: "Invalid archive status." },
        { status: 400 }
      );
    }

    const updateData: {
      folderId?: number | null;
      isArchived?: boolean;
      archivedAt?: Date | null;
    } = {};

    // Validate destination folder.
    if (hasFolderId) {
      let newFolderId: number | null = null;

      if (body.folderId !== null) {
        newFolderId = Number(body.folderId);

        if (
          !Number.isSafeInteger(newFolderId) ||
          newFolderId <= 0
        ) {
          return NextResponse.json(
            { message: "Invalid folder ID." },
            { status: 400 }
          );
        }

        const folder = await prisma.clinicFolder.findUnique({
          where: { id: newFolderId },
        });

        if (!folder) {
          return NextResponse.json(
            { message: "Destination folder not found." },
            { status: 404 }
          );
        }

        // Check destination folder and all its ancestors.
        let currentFolderId: number | null = newFolderId;
        const visited = new Set<number>();

        while (currentFolderId !== null) {
          if (visited.has(currentFolderId)) {
            return NextResponse.json(
              {
                message: "Invalid folder hierarchy detected.",
              },
              { status: 400 }
            );
          }

          visited.add(currentFolderId);

          const currentFolder: {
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

          if (!currentFolder) {
            return NextResponse.json(
              { message: "Invalid folder hierarchy." },
              { status: 400 }
            );
          }

          if (currentFolder.isArchived) {
            return NextResponse.json(
              {
                message:
                  "Cannot move a document into an archived folder.",
              },
              { status: 400 }
            );
          }

          currentFolderId = currentFolder.parentFolderId;
        }
      } else if (document.patientId === null) {
        return NextResponse.json(
          {
            message:
              "A document without a patient cannot be moved outside a clinic folder.",
          },
          { status: 400 }
        );
      }

      updateData.folderId = newFolderId;
    }

    // Update archive status.
    if (hasArchiveStatus) {
      updateData.isArchived = body.isArchived;
      updateData.archivedAt = body.isArchived
        ? new Date()
        : null;
    }

    const updatedDocument = await prisma.document.update({
      where: { id: documentId },
      data: updateData,
    });

    // Log only when the document is newly archived.
    const isNewlyArchived =
      hasArchiveStatus &&
      body.isArchived === true &&
      !document.isArchived;

    if (isNewlyArchived) {
      try {
        const session = await getCurrentSession();

        if (session) {
          await prisma.activityLog.create({
            data: {
              type: "ARCHIVE",
              action: "Archive",
              details: "Archived a document.",
              entityType: "DOCUMENT",
              entityId: String(updatedDocument.id),
              userId: session.user.id,
            },
          });
        }
      } catch (activityError) {
        console.error(
          "[Klaro Archive] Failed to save document archive activity:",
          activityError
        );
      }
    }

    return NextResponse.json(
      {
        message: "Document updated successfully.",
        document: updatedDocument,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Update document error:", error);

    return NextResponse.json(
      { message: "Failed to update document." },
      { status: 500 }
    );
  }
}
