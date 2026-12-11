import { mkdir, readFile, writeFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import path from "path";

export const runtime = "nodejs";

const filePath = path.join(process.cwd(), "data", "face-assignments.json");

function sanitize(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const assignments: Record<string, string> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const personId = (value as Record<string, unknown>)[key];
    if (typeof personId !== "string" || !/^[\w-]+:[\w-]+$/.test(key) || !/^[\w-]+$/.test(personId)) continue;
    assignments[key] = personId;
  }
  return assignments;
}

export async function GET() {
  try {
    return NextResponse.json(sanitize(JSON.parse(await readFile(filePath, "utf8"))));
  } catch {
    return NextResponse.json({});
  }
}

export async function PUT(request: NextRequest) {
  const assignments = sanitize(await request.json().catch(() => null));
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(assignments, null, 2));
  return NextResponse.json(assignments);
}
