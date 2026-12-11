import { driveStatus, readDriveConfig, writeDriveConfig } from "@/lib/google-drive";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(driveStatus(await readDriveConfig()));
}

export async function PUT(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { clientId?: string; clientSecret?: string } | null;
  const clientId = body?.clientId?.trim() || "";
  const clientSecret = body?.clientSecret?.trim() || "";
  if (!clientId) return NextResponse.json({ message: "Enter the Google client ID" }, { status: 400 });
  const current = await readDriveConfig();
  const secret = clientSecret || current.clientSecret;
  if (!secret) return NextResponse.json({ message: "Enter the Google client secret" }, { status: 400 });
  const sameClient = current.clientId === clientId && current.clientSecret === secret;
  await writeDriveConfig({
    clientId,
    clientSecret: secret,
    refreshToken: sameClient ? current.refreshToken : "",
    email: sameClient ? current.email : "",
    oauthState: "",
  });
  return NextResponse.json(driveStatus(await readDriveConfig()));
}

export async function DELETE() {
  const current = await readDriveConfig();
  await writeDriveConfig({ ...current, refreshToken: "", email: "", oauthState: "" });
  return NextResponse.json(driveStatus(await readDriveConfig()));
}
