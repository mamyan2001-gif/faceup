import { mkdir, readFile, writeFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import path from "path";

export const runtime = "nodejs";

const filePath = path.join(process.cwd(), "data", "people.json");

function sanitize(value: unknown) {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const names: Record<string, string> = {};
  if (raw.names && typeof raw.names === "object" && !Array.isArray(raw.names)) {
    for (const [id, name] of Object.entries(raw.names as Record<string, unknown>)) {
      if (typeof name === "string" && /^[\w-]+$/.test(id)) names[id] = name;
    }
  }
  const removed = Array.isArray(raw.removed)
    ? Array.from(new Set(raw.removed.filter((id): id is string => typeof id === "string" && /^[\w-]+$/.test(id))))
    : [];
  const added = Array.isArray(raw.added)
    ? raw.added.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const person = item as Record<string, unknown>;
        if (typeof person.id !== "string" || !/^[\w-]+$/.test(person.id)) return [];
        return [
          {
            id: person.id,
            name: typeof person.name === "string" ? person.name : "",
            thumb: typeof person.thumb === "string" ? person.thumb : "",
            firstSeen: typeof person.firstSeen === "string" ? person.firstSeen : new Date(0).toISOString(),
            lastSeen: typeof person.lastSeen === "string" ? person.lastSeen : new Date(0).toISOString(),
          },
        ];
      })
    : [];
  const portraits: Record<string, true> = {};
  if (raw.portraits && typeof raw.portraits === "object" && !Array.isArray(raw.portraits)) {
    for (const id of Object.keys(raw.portraits as Record<string, unknown>)) {
      if (/^[\w-]+$/.test(id)) portraits[id] = true;
    }
  }
  return { names, removed, added, portraits };
}

export async function GET() {
  try {
    return NextResponse.json(sanitize(JSON.parse(await readFile(filePath, "utf8"))));
  } catch {
    return NextResponse.json(sanitize(null));
  }
}

export async function PUT(request: NextRequest) {
  const roster = sanitize(await request.json().catch(() => null));
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(roster, null, 2));
  return NextResponse.json(roster);
}
