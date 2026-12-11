"use client";

import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

const FALLBACK_REDIRECT = "http://localhost:3000/api/drive/callback";

const TOPICS = [
  {
    id: "photos",
    title: "Photos",
    summary: "Import replaces the photos on screen. People already saved stay in the list.",
    steps: [
      "Click Import Photos and choose JPEG files.",
      "The new files replace the current grid. Members in People are left as they are.",
      "Filter the grid with All, With Faces, Unknown, No Faces, or Group Photos (three or more faces).",
      "Search by member name or file name.",
      "Check the photos you want to include. Check all and Uncheck all follow the current filter and search.",
    ],
  },
  {
    id: "faces",
    title: "Faces",
    summary: "Recognition runs on this computer. Any face can be assigned by hand.",
    steps: [
      "Click Re-run ML. Upload stays unavailable until that run finishes.",
      "Open a photo. A matched face shows the member’s name. A face with no match shows Unknown.",
      "Click the name or Unknown, search the members, and choose the right person. The same step works from All faces.",
      "The assignment is saved and is still there after a restart.",
      "After a successful upload, run recognition again before the next upload.",
    ],
  },
  {
    id: "people",
    title: "People",
    summary: "A member’s portrait is the face used for matching.",
    steps: [
      "Add a member and choose a JPEG portrait.",
      "That portrait becomes the member’s matching face the next time you run recognition.",
      "When a portrait contains several faces, the first face found is the one that is stored.",
      "A member with no portrait is skipped during matching.",
      "Change the name or the portrait from the member’s page. Removing a member takes them off the People list. Their photos stay.",
    ],
  },
  {
    id: "drive",
    title: "Google Drive",
    summary: "Upload needs a Google web client and a signed-in account that owns the folders.",
    steps: [
      "In Google Cloud, enable the Google Drive API.",
      "Set up the OAuth consent screen. While the app is in testing, add the Google account you will sign in with.",
      "Create an OAuth client of type Web application.",
      "Add the redirect URI below.",
      "Open Settings → Drive, paste the client ID and secret, and click Save client.",
      "Click Connect Google Drive and sign in with the account that owns the member folders.",
      "Disconnect ends the sign-in and keeps the saved client.",
    ],
  },
  {
    id: "immich",
    title: "Immich",
    summary: "The API key in General is filled from the local Immich account.",
    steps: [
      "Open the Immich server URL shown in Settings → General and create the admin account the first time.",
      "Reload FaceUP. The Immich API key is created for that account and filled in.",
      "The same key is saved in .env for the older organize.py script.",
    ],
  },
  {
    id: "upload",
    title: "Upload",
    summary: "Each photo is sent to the folder of the first recognized member in it.",
    steps: [
      "Under Member folders, paste each member’s Drive folder link. A folder URL or a folder id both work. The link is kept on this computer.",
      "On Photos, check the files to send. Only checked photos in the current filter are included.",
      "Upload to Drive stays unavailable until Google Drive is connected, at least one photo is checked, and recognition has been run.",
      "A photo with no recognized face is skipped. A member with no folder link is skipped.",
      "In Settings → General, choose Fast, Steady (a 0.1 second pause), or Safe (a 0.5 second pause).",
      "A file that is already in that folder is left there. Cancel upload stops after the file that is already being sent.",
    ],
  },
];

export function Instructions() {
  const [topic, setTopic] = useState(TOPICS[0].id);
  const [redirectUri, setRedirectUri] = useState(FALLBACK_REDIRECT);
  const [copied, setCopied] = useState(false);
  const current = TOPICS.find((item) => item.id === topic) || TOPICS[0];

  useEffect(() => {
    void fetch("/api/drive")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { redirectUri?: string };
        if (body.redirectUri) setRedirectUri(body.redirectUri);
      })
      .catch(() => undefined);
  }, []);

  async function copyRedirect() {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-4 grid items-start gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Instructions" className="flex gap-1 overflow-auto md:flex-col">
        {TOPICS.map((item, index) => {
          const active = item.id === current.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => setTopic(item.id)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-control px-3 py-2 text-left text-sm",
                active ? "bg-surface text-ink shadow-card" : "text-mute hover:text-ink",
              )}
            >
              <span
                className={cn(
                  "grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-medium",
                  active ? "bg-[#2f8fd4] text-white" : "bg-canvas text-mute",
                )}
              >
                {index + 1}
              </span>
              {item.title}
            </button>
          );
        })}
      </nav>
      <article className="rounded-card border border-line p-4">
        <h3 className="text-base font-semibold">{current.title}</h3>
        <p className="mt-1 text-sm text-mute">{current.summary}</p>
        <ol className="mt-4 space-y-3">
          {current.steps.map((step, index) => (
            <li key={step} className="flex gap-3 text-sm">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#2f8fd4] text-xs font-medium text-white">
                {index + 1}
              </span>
              <span className="pt-0.5 leading-5">{step}</span>
            </li>
          ))}
        </ol>
        {current.id === "drive" ? (
          <div className="mt-4 rounded-control border border-line bg-canvas p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium uppercase tracking-wide text-mute">Redirect URI</p>
              <button type="button" onClick={() => void copyRedirect()} className="text-xs font-medium text-[#2f8fd4]">
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 break-all font-mono text-sm text-ink">{redirectUri}</p>
          </div>
        ) : null}
      </article>
    </div>
  );
}
