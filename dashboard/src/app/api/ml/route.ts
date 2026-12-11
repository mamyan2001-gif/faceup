import { preparePerson, recognizeImage } from "@/lib/face-engine";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "Face recognition failed";
  return NextResponse.json({ message }, { status: 502 });
}

export async function POST(request: NextRequest) {
  const type = request.headers.get("content-type") || "";
  try {
    if (type.includes("application/json")) {
      const body = (await request.json()) as { op?: string; id?: string; thumb?: string };
      if (body.op !== "prepare" || !body.id || !body.thumb) {
        return NextResponse.json({ message: "Missing portrait" }, { status: 400 });
      }
      const result = await preparePerson(body.id, body.thumb);
      return NextResponse.json(result);
    }
    const form = await request.formData();
    const image = form.get("image");
    if (!(image instanceof File)) return NextResponse.json({ message: "Missing photo" }, { status: 400 });
    const faces = await recognizeImage(Buffer.from(await image.arrayBuffer()), image.name || "photo.jpg");
    return NextResponse.json({ faces });
  } catch (error) {
    return fail(error);
  }
}
