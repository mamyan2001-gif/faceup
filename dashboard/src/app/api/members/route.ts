import { mkdir, writeFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import path from "path";

export const runtime = "nodejs";

const portraitsDir = path.join(process.cwd(), "data", "member-portraits");

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const id = String(form.get("id") || "");
  const image = form.get("image");
  if (!/^[\w-]+$/.test(id)) return NextResponse.json({ message: "Missing member" }, { status: 400 });
  if (!(image instanceof File)) return NextResponse.json({ message: "Choose a JPG portrait" }, { status: 400 });
  const name = image.name.toLowerCase();
  if (!name.endsWith(".jpg") && !name.endsWith(".jpeg") && image.type !== "image/jpeg") {
    return NextResponse.json({ message: "Choose a JPG portrait" }, { status: 400 });
  }
  await mkdir(portraitsDir, { recursive: true });
  await writeFile(path.join(portraitsDir, `${id}.jpg`), Buffer.from(await image.arrayBuffer()));
  return NextResponse.json({ thumb: `/api/members/${id}` });
}
