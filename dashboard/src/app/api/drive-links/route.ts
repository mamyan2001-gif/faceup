import { mkdir, readFile, writeFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import path from "path";

export const runtime = "nodejs";

const filePath = path.join(process.cwd(), "data", "drive-links.json");

function sanitize(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const links: Record<string, string> = {};
  for (const id of Object.keys(value as Record<string, unknown>).sort()) {
    const link = (value as Record<string, unknown>)[id];
    if (typeof link === "string" && link.trim()) links[id] = link.trim();
  }
  return links;
}

export async function GET() {
  try {
    return NextResponse.json(sanitize(JSON.parse(await readFile(filePath, "utf8"))));
  } catch {
    return NextResponse.json({});
  }
}

export async function PUT(request: NextRequest) {
  const links = sanitize(await request.json().catch(() => null));
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(links, null, 2));
  return NextResponse.json(links);
}
