
import { NextRequest, NextResponse } from "next/server";
import {
  getCurrentSession,
  requireApiSession,
} from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PADDLEOCR_URL =
  process.env.PADDLEOCR_URL ||
  "http://127.0.0.1:8000/ocr";

export async function POST(request: NextRequest) {
  const authError = await requireApiSession();
  if (authError) return authError;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          success: false,
          message: "No image file was uploaded.",
        },
        { status: 400 }
      );
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        {
          success: false,
          message: "Only JPG, PNG, and WEBP images are supported.",
        },
        { status: 400 }
      );
    }

    // Use Undici's own FormData and fetch implementation.
    const {
      Agent,
      fetch: undiciFetch,
      FormData: UndiciFormData,
    } = await import("undici");

    const paddleFormData = new UndiciFormData();

    const fileBuffer = await file.arrayBuffer();

    paddleFormData.append(
      "file",
      new Blob([fileBuffer], { type: file.type }),
      file.name
    );

    const dispatcher = new Agent({
      headersTimeout: 10 * 60 * 1000,
      bodyTimeout: 10 * 60 * 1000,
    });

    let responseText: string;
    let responseStatus: number;
    let responseOk: boolean;
    let contentType: string;

    try {
      const paddleResponse = await undiciFetch(PADDLEOCR_URL, {
        method: "POST",
        body: paddleFormData,
        dispatcher,
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });

      responseStatus = paddleResponse.status;
      responseOk = paddleResponse.ok;
      contentType =
        paddleResponse.headers.get("content-type") || "unknown";

      // Read the response before closing the dispatcher.
      responseText = await paddleResponse.text();
    } finally {
      await dispatcher.close();
    }

    let paddleData: Record<string, unknown>;

    try {
      paddleData = JSON.parse(responseText) as Record<string, unknown>;
    } catch {
      console.error(
        "[Klaro PaddleOCR] Service returned a non-JSON response:",
        {
          status: responseStatus,
          contentType,
        }
      );

      return NextResponse.json(
        {
          success: false,
          message: "PaddleOCR service returned an invalid response.",
          serviceStatus: responseStatus,
          serviceContentType: contentType,
        },
        { status: 502 }
      );
    }

    if (!responseOk) {
      console.error(
        "[Klaro PaddleOCR] Service returned an HTTP error:",
        {
          status: responseStatus,
          contentType,
        }
      );

      const detail =
        typeof paddleData.detail === "string"
          ? paddleData.detail
          : typeof paddleData.message === "string"
            ? paddleData.message
            : "PaddleOCR processing failed.";

      return NextResponse.json(
        {
          success: false,
          message: detail,
        },
        { status: responseStatus }
      );
    }

    // ----------------------------------------------
    // SAVE PADDLEOCR ACTIVITY
    // ----------------------------------------------

    try {
      const session = await getCurrentSession();

      if (session) {
        await prisma.activityLog.create({
          data: {
            type: "OCR",
            action: "OCR",
            details: "Successfully processed a document using PaddleOCR.",
            userId: session.user.id,
          },
        });
      }
    } catch (activityError) {
      // Activity logging must not cause successful OCR
      // processing to fail.
      console.error(
        "[Klaro PaddleOCR] Failed to save activity:",
        activityError
      );
    }

    return NextResponse.json(paddleData, {
      status: 200,
    });
  } catch (error) {
    console.error(
      "[Klaro PaddleOCR] Processing error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        message: "Unable to connect to the PaddleOCR service.",
      },
      { status: 502 }
    );
  }
}
