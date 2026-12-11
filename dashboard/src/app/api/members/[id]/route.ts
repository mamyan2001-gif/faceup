import { readFile, unlink } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import path from "path";

export const runtime = "nodejs";

const portraitsDir = path.join(process.cwd(), "data", "member-portraits");

function safeId(value: string) {
  return /^[\w-]+$/.test(value) ? value : null;
}

function portraitPath(id: string) {
  return path.join(portraitsDir, `${id}.jpg`);
}

export async function GET(_request: NextRequest, context: { params: { id: string } }) {
  const id = safeId(context.params.id);
  if (!id) return NextResponse.json({ message: "Missing member" }, { status: 400 });
  try {
    const bytes = await readFile(portraitPath(id));
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "content-type": "image/jpeg", "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({ message: "Portrait not found" }, { status: 404 });
  }
}

export async function DELETE(_request: NextRequest, context: { params: { id: string } }) {
  const id = safeId(context.params.id);
  if (!id) return NextResponse.json({ message: "Missing member" }, { status: 400 });
  await unlink(portraitPath(id)).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
