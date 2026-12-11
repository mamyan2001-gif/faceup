import { authorizationUrl, newOauthState, readDriveConfig, writeDriveConfig } from "@/lib/google-drive";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST() {
  const config = await readDriveConfig();
  if (!config.clientId || !config.clientSecret) {
    return NextResponse.json({ message: "Save a Google client ID and secret first" }, { status: 400 });
  }
  const state = newOauthState();
  await writeDriveConfig({ ...config, oauthState: state });
  return NextResponse.json({ url: authorizationUrl(config, state) });
}
