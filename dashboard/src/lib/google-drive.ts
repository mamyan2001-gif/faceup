import { promises as fs } from "fs";
import path from "path";
import { randomBytes } from "crypto";

export const DRIVE_REDIRECT_URI = "http://localhost:3000/api/drive/callback";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const configPath = path.join(process.cwd(), "data", "google-drive.json");

export type DriveConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  email: string;
  oauthState: string;
};

const emptyConfig = (): DriveConfig => ({
  clientId: "",
  clientSecret: "",
  refreshToken: "",
  email: "",
  oauthState: "",
});

export async function readDriveConfig(): Promise<DriveConfig> {
  try {
    const raw = JSON.parse(await fs.readFile(configPath, "utf8")) as Partial<DriveConfig>;
    return {
      clientId: typeof raw.clientId === "string" ? raw.clientId : "",
      clientSecret: typeof raw.clientSecret === "string" ? raw.clientSecret : "",
      refreshToken: typeof raw.refreshToken === "string" ? raw.refreshToken : "",
      email: typeof raw.email === "string" ? raw.email : "",
      oauthState: typeof raw.oauthState === "string" ? raw.oauthState : "",
    };
  } catch {
    return emptyConfig();
  }
}

export async function writeDriveConfig(config: DriveConfig) {
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(config, null, 2));
}

export function driveStatus(config: DriveConfig) {
  return {
    configured: Boolean(config.clientId && config.clientSecret),
    connected: Boolean(config.refreshToken),
    email: config.email,
    clientId: config.clientId,
    redirectUri: DRIVE_REDIRECT_URI,
  };
}

export function authorizationUrl(config: DriveConfig, state: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", DRIVE_REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", DRIVE_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
}

export function newOauthState() {
  return randomBytes(16).toString("hex");
}

export function folderIdFromLink(link: string) {
  const trimmed = link.trim();
  const folder = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folder) return folder[1];
  const query = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (query) return query[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

async function googleMessage(response: Response) {
  const body = (await response.json().catch(() => null)) as {
    error?: string | { message?: string };
    error_description?: string;
  } | null;
  if (!body) return `Google Drive returned ${response.status}`;
  if (typeof body.error === "string") return body.error_description || body.error;
  return body.error?.message || body.error_description || `Google Drive returned ${response.status}`;
}

async function accessToken(config: DriveConfig) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const body = (await response.json().catch(() => null)) as { access_token?: string; error_description?: string } | null;
  if (!response.ok || !body?.access_token) {
    throw new Error(body?.error_description || "Google rejected the saved sign-in. Connect again in Settings.");
  }
  return body.access_token;
}

export async function exchangeCode(config: DriveConfig, code: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: DRIVE_REDIRECT_URI,
    }),
  });
  const body = (await response.json().catch(() => null)) as { refresh_token?: string; access_token?: string; error_description?: string } | null;
  if (!response.ok || !body?.access_token) {
    throw new Error(body?.error_description || "Google did not return a sign-in token");
  }
  const refreshToken = body.refresh_token || config.refreshToken;
  if (!refreshToken) throw new Error("Google did not return a refresh token. Connect again and allow access.");
  const about = await fetch("https://www.googleapis.com/drive/v3/about?fields=user", {
    headers: { authorization: `Bearer ${body.access_token}` },
  });
  const profile = (await about.json().catch(() => null)) as { user?: { emailAddress?: string } } | null;
  return { refreshToken, email: profile?.user?.emailAddress || "" };
}

function safeFilename(name: string) {
  const base = path.basename(name).replace(/[\u0000-\u001f]/g, "").trim();
  return base || "photo.jpg";
}

export async function uploadToDrive(filename: string, bytes: Buffer, mime: string, folderLink: string) {
  const config = await readDriveConfig();
  if (!config.refreshToken || !config.clientId || !config.clientSecret) {
    throw new Error("Connect Google Drive in Settings before uploading");
  }
  const folderId = folderIdFromLink(folderLink);
  if (!folderId) throw new Error("That member link is not a Google Drive folder");
  const token = await accessToken(config);
  const folderResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files/${folderId}?fields=id,name,mimeType&supportsAllDrives=true`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!folderResponse.ok) throw new Error(await googleMessage(folderResponse));
  const folder = (await folderResponse.json()) as { name?: string; mimeType?: string };
  if (folder.mimeType !== "application/vnd.google-apps.folder") {
    throw new Error("That Drive link is not a folder");
  }
  const name = safeFilename(filename);
  const query = `name = '${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed = false`;
  const existingResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!existingResponse.ok) throw new Error(await googleMessage(existingResponse));
  const existing = (await existingResponse.json()) as { files?: { id: string }[] };
  if (existing.files && existing.files.length > 0) {
    return { skipped: true, folderName: folder.name || "Drive folder" };
  }
  const boundary = `faceup_${randomBytes(8).toString("hex")}`;
  const metadata = JSON.stringify({ name, parents: [folderId] });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mime || "image/jpeg"}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const uploaded = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name&supportsAllDrives=true",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!uploaded.ok) throw new Error(await googleMessage(uploaded));
  return { skipped: false, folderName: folder.name || "Drive folder" };
}
