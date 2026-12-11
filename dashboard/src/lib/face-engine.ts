import { promises as fs } from "fs";
import path from "path";

const ML_URL = "http://127.0.0.1:3003/predict";
const MATCH_DISTANCE = 0.5;
const CACHE_PATH = "/tmp/faceflow-gallery.json";

const ENTRIES = JSON.stringify({
  "facial-recognition": {
    detection: { modelName: "buffalo_l", options: { minScore: 0.7 } },
    recognition: { modelName: "buffalo_l" },
  },
});

type Gallery = Record<string, { id: string; vector: number[] }>;

export interface RecognizedFace {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  personId: string | null;
  distance: number | null;
}

let gallery: Gallery | null = null;

function memberFile(thumb: string) {
  const pathOnly = thumb.split("?")[0];
  const official = pathOnly.match(/^\/members\/([A-Za-z0-9_.-]+\.jpe?g)$/i);
  if (official) return path.join(process.cwd(), "public", "members", official[1]);
  const custom = pathOnly.match(/^\/api\/members\/([A-Za-z0-9_-]+)$/);
  if (custom) return path.join(process.cwd(), "data", "member-portraits", `${custom[1]}.jpg`);
  return null;
}

async function readGallery(refresh = false) {
  if (gallery && !refresh) return gallery;
  try {
    const vectors = JSON.parse(await fs.readFile(CACHE_PATH, "utf8")) as Record<string, number[]>;
    const next: Gallery = gallery ? { ...gallery } : {};
    for (const [thumb, vector] of Object.entries(vectors)) {
      if (!Array.isArray(vector) || vector.length === 0) continue;
      next[thumb] = { id: next[thumb]?.id || "", vector };
    }
    gallery = next;
  } catch {
    gallery = gallery || {};
  }
  return gallery;
}

async function writeVectors() {
  const current = await readGallery();
  const vectors = Object.fromEntries(Object.entries(current).map(([thumb, entry]) => [thumb, entry.vector]));
  const temporary = `${CACHE_PATH}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(vectors));
  await fs.rename(temporary, CACHE_PATH);
}

function normalize(values: number[]) {
  const scale = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  if (!scale) return null;
  return values.map((value) => value / scale);
}

function distance(left: number[], right: number[]) {
  let dot = 0;
  for (let index = 0; index < left.length; index += 1) dot += left[index] * right[index];
  return 1 - dot;
}

async function predict(bytes: Buffer, filename: string) {
  const boundary = `----faceflow${Math.random().toString(16).slice(2)}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="entries"\r\n\r\n${ENTRIES}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${filename}"\r\nContent-Type: image/jpeg\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  let response: Response;
  try {
    response = await fetch(ML_URL, {
      method: "POST",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      body: Buffer.concat([head, bytes, tail]),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new Error(timedOut ? "Face engine timed out" : "Face engine is not running");
  }
  if (!response.ok) throw new Error(`Face engine returned HTTP ${response.status}`);
  return (await response.json()) as {
    "facial-recognition"?: Array<{
      boundingBox?: { x1: number; y1: number; x2: number; y2: number };
      embedding?: string | number[];
      score?: number;
    }>;
    imageWidth?: number;
    imageHeight?: number;
  };
}

async function embeddingFor(bytes: Buffer, filename: string) {
  const payload = await predict(bytes, filename);
  const face = payload["facial-recognition"]?.[0];
  if (!face?.embedding) return null;
  const raw = typeof face.embedding === "string" ? (JSON.parse(face.embedding) as number[]) : face.embedding;
  return normalize(raw.map(Number));
}

export async function preparePerson(id: string, thumb: string) {
  const file = memberFile(thumb);
  if (!file) throw new Error("That portrait is not in the local face database");
  let current = await readGallery();
  if (!current[thumb]?.vector.length) current = await readGallery(true);
  const known = current[thumb];
  if (known?.vector.length) {
    known.id = id;
    return { cached: true };
  }
  const vector = await embeddingFor(await fs.readFile(file), path.basename(file));
  if (!vector) throw new Error(`No face found in ${path.basename(file)}`);
  current[thumb] = { id, vector };
  await writeVectors();
  return { cached: false };
}

function matchPerson(vector: number[]) {
  const current = gallery || {};
  let personId: string | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const entry of Object.values(current)) {
    if (!entry.id || entry.vector.length !== vector.length) continue;
    const gap = distance(vector, entry.vector);
    if (gap < best) {
      best = gap;
      personId = entry.id;
    }
  }
  if (personId === null || best > MATCH_DISTANCE) return { personId: null, distance: Number.isFinite(best) ? best : null };
  return { personId, distance: best };
}

export async function recognizeImage(bytes: Buffer, filename: string) {
  await readGallery();
  const payload = await predict(bytes, filename);
  const width = payload.imageWidth || 1;
  const height = payload.imageHeight || 1;
  const faces: RecognizedFace[] = [];
  for (const face of payload["facial-recognition"] || []) {
    if (!face.embedding || !face.boundingBox) continue;
    const raw = typeof face.embedding === "string" ? (JSON.parse(face.embedding) as number[]) : face.embedding;
    const vector = normalize(raw.map(Number));
    if (!vector) continue;
    const box = face.boundingBox;
    const match = matchPerson(vector);
    faces.push({
      x: Math.max(0, box.x1 / width),
      y: Math.max(0, box.y1 / height),
      w: Math.max(0, (box.x2 - box.x1) / width),
      h: Math.max(0, (box.y2 - box.y1) / height),
      score: Number(face.score || 0),
      personId: match.personId,
      distance: match.distance,
    });
  }
  return faces;
}
