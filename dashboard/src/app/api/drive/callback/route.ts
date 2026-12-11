import { exchangeCode, readDriveConfig, writeDriveConfig } from "@/lib/google-drive";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function back(request: NextRequest, drive: string, message?: string) {
  const url = new URL("/", request.url);
  url.searchParams.set("drive", drive);
  if (message) url.searchParams.set("message", message.slice(0, 180));
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const denied = params.get("error");
  if (denied) return back(request, "error", "Google Drive connection was cancelled");
  const code = params.get("code") || "";
  const state = params.get("state") || "";
  const config = await readDriveConfig();
  if (!code || !state || state !== config.oauthState) {
    return back(request, "error", "Google Drive connection expired. Try Connect again.");
  }
  try {
    const session = await exchangeCode(config, code);
    await writeDriveConfig({
      ...config,
      refreshToken: session.refreshToken,
      email: session.email,
      oauthState: "",
    });
    return back(request, "connected");
  } catch (error) {
    await writeDriveConfig({ ...config, oauthState: "" });
    const message = error instanceof Error ? error.message : "Google Drive connection failed";
    return back(request, "error", message);
  }
}
