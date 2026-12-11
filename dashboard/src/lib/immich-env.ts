import { execFile } from "child_process";
import { createHash, randomBytes } from "crypto";
import { promises as fs } from "fs";
import { homedir } from "os";
import path from "path";

const envPath = path.resolve(process.cwd(), "..", ".env");

function parseEnv(text: string) {
  const values: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const eq = trimmed.indexOf("=");
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function run(bin: string, args: string[], input: string) {
  return new Promise<{ code: number; stdout: string }>((resolve) => {
    const child = execFile(
      bin,
      args,
      {
        env: {
          ...process.env,
          PATH: `${homedir()}/.local/bin:/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ""}`,
        },
      },
      (error, stdout) => {
        resolve({ code: error ? 1 : 0, stdout: String(stdout || "") });
      },
    );
    child.stdin?.end(input);
  });
}

async function createImmichKey() {
  const token = randomBytes(32).toString("base64").replace(/\W/g, "");
  const hash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO api_key (name, key, "userId", permissions)
SELECT 'FaceUP', decode('${hash}', 'hex'), id, ARRAY['all']::varchar[]
FROM "user"
WHERE "isAdmin" = true AND "deletedAt" IS NULL
ORDER BY "createdAt"
LIMIT 1
RETURNING id;`;
  const result = await run(
    "docker",
    ["exec", "-i", "immich_postgres", "psql", "-U", "postgres", "-d", "immich", "-tA", "-v", "ON_ERROR_STOP=1"],
    sql,
  );
  if (result.code !== 0 || !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(result.stdout)) return "";
  return token;
}

async function writeKey(token: string) {
  const text = await fs.readFile(envPath, "utf8");
  const line = `IMMICH_API_KEY=${token}`;
  const next = /^IMMICH_API_KEY=.*$/m.test(text) ? text.replace(/^IMMICH_API_KEY=.*$/m, line) : `${text.replace(/\s*$/, "\n")}${line}\n`;
  await fs.writeFile(envPath, next);
}

const lockPath = "/tmp/faceup-immich-key.lock";

async function loadImmichConfig() {
  let text = "";
  try {
    text = await fs.readFile(envPath, "utf8");
  } catch {
    return { url: "http://localhost:2283", apiKey: "" };
  }
  const saved = parseEnv(text);
  const url = saved.IMMICH_URL || "http://localhost:2283";
  if (saved.IMMICH_API_KEY) return { url, apiKey: saved.IMMICH_API_KEY };
  let locked = false;
  try {
    await fs.writeFile(lockPath, String(process.pid), { flag: "wx" });
    locked = true;
  } catch {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const next = parseEnv(await fs.readFile(envPath, "utf8").catch(() => ""));
      if (next.IMMICH_API_KEY) return { url: next.IMMICH_URL || url, apiKey: next.IMMICH_API_KEY };
    }
    return { url, apiKey: "" };
  }
  try {
    const current = parseEnv(await fs.readFile(envPath, "utf8"));
    if (current.IMMICH_API_KEY) return { url: current.IMMICH_URL || url, apiKey: current.IMMICH_API_KEY };
    const apiKey = await createImmichKey();
    if (!apiKey) return { url, apiKey: "" };
    await writeKey(apiKey);
    return { url, apiKey };
  } finally {
    if (locked) await fs.unlink(lockPath).catch(() => undefined);
  }
}

let pending: Promise<{ url: string; apiKey: string }> | null = null;

export function ensureImmichConfig() {
  if (!pending) {
    pending = loadImmichConfig().finally(() => {
      pending = null;
    });
  }
  return pending;
}
