import { uploadToDrive } from "@/lib/google-drive";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ message: "Missing photo or Drive folder" }, { status: 400 });
  const file = form.get("file");
  const filename = form.get("filename");
  const folder = form.get("folder");
  if (!(file instanceof File) || typeof filename !== "string" || typeof folder !== "string") {
    return NextResponse.json({ message: "Missing photo or Drive folder" }, { status: 400 });
  }
  try {
    const result = await uploadToDrive(filename, Buffer.from(await file.arrayBuffer()), file.type || "image/jpeg", folder);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";
    return NextResponse.json({ message }, { status: 502 });
  }
}
