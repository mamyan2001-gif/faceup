import { ensureImmichConfig } from "@/lib/immich-env";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(await ensureImmichConfig());
}
