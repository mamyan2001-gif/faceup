import type { Activity, Person, Photo } from "@/types";
import faceBoxes from "@/lib/face-boxes.json";
import memberFiles from "@/lib/members.json";

const FILES = [...memberFiles].sort((a, b) => {
  const last = (file: string) => file.replace(/\.jpg$/i, "").split("_").slice(1).join(" ");
  return last(a).localeCompare(last(b)) || a.localeCompare(b);
});

function displayName(file: string) {
  return file.replace(/\.jpg$/i, "").replace(/_/g, " ");
}

function day(offset: number) {
  const date = new Date("2026-12-06T12:00:00Z");
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString();
}

export function buildSample() {
  const people: Person[] = FILES.map((file, index) => ({
    id: `p${index + 1}`,
    name: displayName(file),
    thumb: `/members/${file}`,
    firstSeen: day(126 - (index % 50)),
    lastSeen: day(index % 28),
  }));

  const photos: Photo[] = FILES.map((file, index) => ({
    id: `asset-${index + 1}`,
      filename: `${displayName(file)}.jpg`,
    src: `/members/${file}`,
    createdAt: day(100 - (index % 80)),
    uploaded: index < 72,
    faces: [
      {
        id: `f-${index}`,
        personId: people[index].id,
        ...(faceBoxes[file as keyof typeof faceBoxes] || { x: 0.31, y: 0.06, w: 0.38, h: 0.26 }),
      },
    ],
  }));

  const activity: Activity[] = [
    { id: "a1", at: "2026-12-06T09:02:00Z", message: "Imported 104 official portraits" },
    { id: "a2", at: "2026-12-06T09:14:00Z", message: "Detected 104 faces" },
    { id: "a3", at: "2026-12-06T09:21:00Z", message: "Matched the 9th National Assembly" },
    { id: "a4", at: "2026-12-06T09:40:00Z", message: "Named 'Ruben Rubinyan'" },
    { id: "a5", at: "2026-12-06T09:41:00Z", message: "Named 'Hayk Konjoryan'" },
    { id: "a6", at: "2026-12-06T10:05:00Z", message: "Named 'Vahagn Aleksanyan'" },
    { id: "a7", at: "2026-12-06T10:18:00Z", message: "Named 'Aram Vardevanyan'" },
    { id: "a8", at: "2026-12-06T11:02:00Z", message: "Uploaded 72 portraits to Drive" },
    { id: "a9", at: "2026-12-06T11:40:00Z", message: "32 portraits are still waiting" },
    { id: "a10", at: "2026-12-06T12:03:00Z", message: "Artur Sargsyan has no official portrait" },
  ];

  return { photos, people, activity };
}

export const SAMPLE = buildSample();
