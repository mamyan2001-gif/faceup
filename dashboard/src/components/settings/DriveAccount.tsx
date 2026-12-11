"use client";

import { useFaceFlow } from "@/lib/store";
import { useEffect, useState } from "react";

type DriveStatus = {
  configured: boolean;
  connected: boolean;
  email: string;
  clientId: string;
  redirectUri: string;
};

const emptyStatus: DriveStatus = {
  configured: false,
  connected: false,
  email: "",
  clientId: "",
  redirectUri: "http://localhost:3000/api/drive/callback",
};

export function DriveAccount() {
  const refreshDrive = useFaceFlow((state) => state.refreshDrive);
  const [status, setStatus] = useState<DriveStatus>(emptyStatus);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/drive");
    if (!response.ok) return;
    const next = (await response.json()) as DriveStatus;
    setStatus(next);
    setClientId(next.clientId || "");
    void refreshDrive();
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function save() {
    setBusy(true);
    setMessage("");
    const response = await fetch("/api/drive", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    const body = (await response.json().catch(() => null)) as (DriveStatus & { message?: string }) | null;
    setBusy(false);
    if (!response.ok || !body) {
      setMessage(body?.message || "Could not save the Google client");
      return;
    }
    setStatus(body);
    setClientId(body.clientId || "");
    setClientSecret("");
    setMessage(body.connected ? "Google client saved" : "Google client saved. Connect the account next.");
  }

  async function connect() {
    setBusy(true);
    setMessage("");
    const response = await fetch("/api/drive/connect", { method: "POST" });
    const body = (await response.json().catch(() => null)) as { url?: string; message?: string } | null;
    if (!response.ok || !body?.url) {
      setBusy(false);
      setMessage(body?.message || "Could not start the Google sign-in");
      return;
    }
    window.location.href = body.url;
  }

  async function disconnect() {
    setBusy(true);
    const response = await fetch("/api/drive", { method: "DELETE" });
    const body = (await response.json().catch(() => null)) as DriveStatus | null;
    setBusy(false);
    if (body) setStatus(body);
    setMessage("Google Drive disconnected");
  }

  return (
    <section className="mt-4 rounded-card border border-line p-4">
      <h3 className="text-sm font-semibold">Google account</h3>
      <label className="mt-4 block text-sm text-mute">
        Redirect URI
        <input
          readOnly
          value={status.redirectUri}
          className="mt-1 h-10 w-full rounded-control border border-line bg-canvas px-3 text-ink"
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <label className="mt-3 block text-sm text-mute">
        Client ID
        <input
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
          className="mt-1 h-10 w-full rounded-control border border-line bg-canvas px-3 text-ink"
        />
      </label>
      <label className="mt-3 block text-sm text-mute">
        Client secret
        <input
          type="password"
          value={clientSecret}
          onChange={(event) => setClientSecret(event.target.value)}
          placeholder={status.configured ? "Saved. Enter a new secret to replace it." : ""}
          className="mt-1 h-10 w-full rounded-control border border-line bg-canvas px-3 text-ink"
        />
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className="h-10 rounded-control bg-[#2f8fd4] px-4 text-sm font-medium text-white disabled:opacity-50" disabled={busy} onClick={() => void save()}>
          Save client
        </button>
        {status.connected ? (
          <button type="button" className="h-10 rounded-control border border-line px-4 text-sm font-medium disabled:opacity-50" disabled={busy} onClick={() => void disconnect()}>
            Disconnect
          </button>
        ) : (
          <button type="button" className="h-10 rounded-control border border-line px-4 text-sm font-medium disabled:opacity-50" disabled={busy || !status.configured} onClick={() => void connect()}>
            Connect Google Drive
          </button>
        )}
      </div>
      {message ? <p className="mt-2 text-sm text-ink">{message}</p> : null}
    </section>
  );
}
