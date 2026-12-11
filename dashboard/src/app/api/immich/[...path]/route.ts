import { NextRequest, NextResponse } from "next/server";

async function forward(request: NextRequest, path: string[]) {
  const incoming = new URL(request.url);
  const base = request.headers.get("x-immich-url") || incoming.searchParams.get("u") || "http://localhost:2283";
  const key = request.headers.get("x-immich-key") || incoming.searchParams.get("k") || "";
  incoming.searchParams.delete("u");
  incoming.searchParams.delete("k");
  const query = incoming.searchParams.toString();
  const target = `${base.replace(/\/$/, "")}/api/${path.join("/")}${query ? `?${query}` : ""}`;
  const headers = new Headers();
  if (key) headers.set("x-api-key", key);
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  try {
    const response = await fetch(target, { method: request.method, headers, body });
    const bytes = await response.arrayBuffer();
    return new NextResponse(bytes, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/octet-stream",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Immich is unreachable";
    return NextResponse.json({ message }, { status: 502 });
  }
}

type Context = { params: { path: string[] } };

export function GET(request: NextRequest, context: Context) {
  return forward(request, context.params.path);
}
export function POST(request: NextRequest, context: Context) {
  return forward(request, context.params.path);
}
export function PUT(request: NextRequest, context: Context) {
  return forward(request, context.params.path);
}
export function DELETE(request: NextRequest, context: Context) {
  return forward(request, context.params.path);
}
