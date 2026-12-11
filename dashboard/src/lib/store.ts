"use client";

import { delayFor } from "@/lib/drive";
import { loadPipeline, savePersonName } from "@/lib/api";
import { missingDriveMessage, peopleMissingDriveLink, photoInView } from "@/lib/people";
import { clock } from "@/lib/utils";
import type { Activity, LogLine, Person, Photo, Settings, TabId } from "@/types";
import { create } from "zustand";

export interface ToastItem {
  id: string;
  message: string;
  undo?: () => void;
}

interface FaceState {
  tab: TabId;
  settings: Settings;
  photos: Photo[];
  people: Person[];
  activity: Activity[];
  selectedPhotoId: string | null;
  selectedPersonId: string | null;
  mergeOpen: boolean;
  splitMode: boolean;
  splitSelection: string[];
  onboarded: boolean;
  banner: string | null;
  toasts: ToastItem[];
  uploadRunning: boolean;
  uploadLog: LogLine[];
  uploadDone: number;
  uploadTotal: number;
  mlRunning: boolean;
  mlProgress: string | null;
  mlReady: boolean;
  driveLinks: Record<string, string>;
  faceAssignments: Record<string, string>;
  roster: Roster;
  photoFilter: string;
  photoQuery: string;
  checkedIds: Record<string, true>;
  booted: boolean;
  setTab: (tab: TabId) => void;
  patchSettings: (patch: Partial<Settings>) => void;
  dismissOnboarding: () => void;
  toast: (message: string, undo?: () => void) => void;
  dismissToast: (id: string) => void;
  selectPhoto: (id: string | null) => void;
  selectPerson: (id: string | null) => void;
  setMergeOpen: (open: boolean) => void;
  setSplitMode: (on: boolean) => void;
  toggleSplit: (photoId: string) => void;
  hydrate: (force?: boolean) => Promise<void>;
  importPhotos: (files: File[]) => void;
  rerunMl: () => Promise<void>;
  namePerson: (id: string, name: string) => void;
  addPerson: (name: string, file?: File | null) => Promise<boolean>;
  changePortrait: (id: string, file: File) => Promise<boolean>;
  nameAll: () => void;
  undoName: (id: string, previous: string) => void;
  mergeInto: (targetId: string) => void;
  splitSelected: () => void;
  dismissPerson: (id: string) => void;
  driveConnected: boolean;
  refreshDrive: () => Promise<void>;
  fillImmichKey: () => Promise<void>;
  startUpload: () => Promise<void>;
  cancelUpload: () => void;
  clearBanner: () => void;
  clearUploadResult: () => void;
  setDriveLink: (id: string, link: string) => void;
  assignFace: (photoId: string, faceId: string, personId: string) => void;
  setPhotoFilter: (filter: string) => void;
  setPhotoQuery: (query: string) => void;
  togglePhotoCheck: (id: string) => void;
  checkPhotos: (ids: string[]) => void;
  uncheckPhotos: (ids: string[]) => void;
}

const defaultSettings: Settings = {
  immichUrl: "http://localhost:2283",
  apiKey: "",
  threshold: 0.4,
  uploadSpeed: "steady",
  theme: "dark",
  mockMode: true,
};

let uploadTimer: ReturnType<typeof setTimeout> | null = null;
let stopUpload = false;
let hydrateStarted = false;

const PROGRESS_KEY = "faceflow-progress";
const DRIVE_LINKS_KEY = "faceflow-drive-links";
const FACE_ASSIGNMENTS_KEY = "faceflow-face-assignments";
const ML_READY_KEY = "faceflow-ml-ready";
const PEOPLE_KEY = "faceflow-people";

interface Roster {
  names: Record<string, string>;
  removed: string[];
  added: Person[];
  portraits: Record<string, true>;
}

function emptyRoster(): Roster {
  return { names: {}, removed: [], added: [], portraits: {} };
}

function sanitizeRoster(value: unknown): Roster {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const names: Record<string, string> = {};
  if (raw.names && typeof raw.names === "object" && !Array.isArray(raw.names)) {
    for (const [id, name] of Object.entries(raw.names as Record<string, unknown>)) {
      if (typeof name === "string") names[id] = name;
    }
  }
  const removed = Array.isArray(raw.removed)
    ? Array.from(new Set(raw.removed.filter((id): id is string => typeof id === "string" && /^[\w-]+$/.test(id))))
    : [];
  const added: Person[] = [];
  if (Array.isArray(raw.added)) {
    for (const item of raw.added) {
      if (!item || typeof item !== "object") continue;
      const person = item as Partial<Person>;
      if (typeof person.id !== "string" || !/^[\w-]+$/.test(person.id)) continue;
      added.push({
        id: person.id,
        name: typeof person.name === "string" ? person.name : "",
        thumb: typeof person.thumb === "string" ? person.thumb : "",
        firstSeen: typeof person.firstSeen === "string" ? person.firstSeen : new Date(0).toISOString(),
        lastSeen: typeof person.lastSeen === "string" ? person.lastSeen : new Date(0).toISOString(),
      });
    }
  }
  const portraits: Record<string, true> = {};
  if (raw.portraits && typeof raw.portraits === "object" && !Array.isArray(raw.portraits)) {
    for (const id of Object.keys(raw.portraits as Record<string, unknown>)) {
      if (/^[\w-]+$/.test(id)) portraits[id] = true;
    }
  }
  return { names, removed, added, portraits };
}

function readRoster(): Roster {
  if (typeof window === "undefined") return emptyRoster();
  try {
    const raw = localStorage.getItem(PEOPLE_KEY);
    return raw ? sanitizeRoster(JSON.parse(raw)) : emptyRoster();
  } catch {
    return emptyRoster();
  }
}

function persistRoster(roster: Roster) {
  const saved = sanitizeRoster(roster);
  localStorage.setItem(PEOPLE_KEY, JSON.stringify(saved));
  void fetch("/api/people", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(saved),
  }).catch(() => undefined);
  return saved;
}

async function loadRoster(): Promise<Roster> {
  const local = readRoster();
  try {
    const response = await fetch("/api/people");
    if (!response.ok) return local;
    const saved = sanitizeRoster(await response.json());
    const merged = sanitizeRoster({
      names: { ...local.names, ...saved.names },
      removed: [...saved.removed, ...local.removed],
      added: [...saved.added, ...local.added.filter((person) => !saved.added.some((item) => item.id === person.id))],
      portraits: { ...local.portraits, ...saved.portraits },
    });
    if (JSON.stringify(merged) !== JSON.stringify(local) || JSON.stringify(merged) !== JSON.stringify(saved)) {
      return persistRoster(merged);
    }
    return merged;
  } catch {
    return local;
  }
}

function applyRoster(people: Person[], roster: Roster): Person[] {
  const removed = new Set(roster.removed);
  const base = people
    .filter((person) => !removed.has(person.id))
    .map((person) => ({
      ...person,
      name: roster.names[person.id] ?? person.name,
      thumb: roster.portraits[person.id] ? `/api/members/${person.id}` : person.thumb,
    }));
  const known = new Set(base.map((person) => person.id));
  const extra = roster.added
    .filter((person) => !removed.has(person.id) && !known.has(person.id))
    .map((person) => ({
      ...person,
      name: roster.names[person.id] ?? person.name,
      thumb: roster.portraits[person.id] ? `/api/members/${person.id}` : person.thumb,
    }));
  return [...base, ...extra];
}

function dropId(roster: Roster, id: string): Roster {
  const names = { ...roster.names };
  const portraits = { ...roster.portraits };
  delete names[id];
  delete portraits[id];
  const added = roster.added.filter((person) => person.id !== id);
  const removed = roster.added.some((person) => person.id === id)
    ? roster.removed
    : Array.from(new Set([...roster.removed, id]));
  return { names, removed, added, portraits };
}

function readMlReady() {
  if (typeof window === "undefined") return true;
  return sessionStorage.getItem(ML_READY_KEY) !== "0";
}

function writeMlReady(ready: boolean) {
  sessionStorage.setItem(ML_READY_KEY, ready ? "1" : "0");
}

function sanitizeDriveLinks(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const links: Record<string, string> = {};
  for (const id of Object.keys(value as Record<string, unknown>).sort()) {
    const link = (value as Record<string, unknown>)[id];
    if (typeof link === "string" && link.trim()) links[id] = link.trim();
  }
  return links;
}

function readDriveLinks(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(DRIVE_LINKS_KEY);
    if (!raw) return {};
    return sanitizeDriveLinks(JSON.parse(raw));
  } catch {
    return {};
  }
}

function persistDriveLinks(driveLinks: Record<string, string>) {
  localStorage.setItem(DRIVE_LINKS_KEY, JSON.stringify(driveLinks));
  void fetch("/api/drive-links", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(driveLinks),
  }).catch(() => undefined);
}

function sanitizeFaceAssignments(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const assignments: Record<string, string> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const personId = (value as Record<string, unknown>)[key];
    if (typeof personId !== "string" || !/^[\w-]+:[\w-]+$/.test(key) || !/^[\w-]+$/.test(personId)) continue;
    assignments[key] = personId;
  }
  return assignments;
}

function readFaceAssignments(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(FACE_ASSIGNMENTS_KEY);
    if (!raw) return {};
    return sanitizeFaceAssignments(JSON.parse(raw));
  } catch {
    return {};
  }
}

function persistFaceAssignments(faceAssignments: Record<string, string>) {
  localStorage.setItem(FACE_ASSIGNMENTS_KEY, JSON.stringify(faceAssignments));
  void fetch("/api/face-assignments", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(faceAssignments),
  }).catch(() => undefined);
}

async function loadFaceAssignments(): Promise<Record<string, string>> {
  const local = readFaceAssignments();
  try {
    const response = await fetch("/api/face-assignments");
    if (!response.ok) return local;
    const saved = sanitizeFaceAssignments(await response.json());
    const merged = sanitizeFaceAssignments({ ...local, ...saved });
    const same = (left: Record<string, string>, right: Record<string, string>) => JSON.stringify(left) === JSON.stringify(right);
    if (!same(merged, local)) localStorage.setItem(FACE_ASSIGNMENTS_KEY, JSON.stringify(merged));
    if (!same(merged, saved)) persistFaceAssignments(merged);
    return merged;
  } catch {
    return local;
  }
}

function facesWithAssignments(photo: Photo, assignments: Record<string, string>, memberIds: Set<string>) {
  return photo.faces.map((face) => {
    const assigned = assignments[`${photo.id}:${face.id}`];
    const personId = assigned ?? face.personId;
    return { ...face, personId: personId && memberIds.has(personId) ? personId : null };
  });
}

async function loadDriveLinks(): Promise<Record<string, string>> {
  const local = readDriveLinks();
  try {
    const response = await fetch("/api/drive-links");
    if (!response.ok) return local;
    const saved = sanitizeDriveLinks(await response.json());
    const merged = sanitizeDriveLinks({ ...local, ...saved });
    const same = (left: Record<string, string>, right: Record<string, string>) =>
      JSON.stringify(left) === JSON.stringify(right);
    if (!same(merged, local)) localStorage.setItem(DRIVE_LINKS_KEY, JSON.stringify(merged));
    if (!same(merged, saved)) persistDriveLinks(merged);
    return merged;
  } catch {
    return local;
  }
}

function readProgress(): { uploadedIds: string[]; names: Record<string, string> } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uploadedIds?: string[]; names?: Record<string, string> };
    return {
      uploadedIds: parsed.uploadedIds || [],
      names: parsed.names || {},
    };
  } catch {
    return null;
  }
}

function writeProgress(photos: Photo[], people: Person[]) {
  sessionStorage.setItem(
    PROGRESS_KEY,
    JSON.stringify({
      uploadedIds: photos.filter((photo) => photo.uploaded).map((photo) => photo.id),
      names: Object.fromEntries(people.map((person) => [person.id, person.name])),
    }),
  );
}

function isJpeg(file: File) {
  const name = file.name.toLowerCase();
  return file.type === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg");
}

function releasePhotoUrls(photos: Photo[]) {
  for (const photo of photos) {
    if (photo.src.startsWith("blob:")) URL.revokeObjectURL(photo.src);
  }
}

function pushActivity(list: Activity[], message: string): Activity[] {
  return [{ id: crypto.randomUUID(), at: new Date().toISOString(), message }, ...list].slice(0, 10);
}

function readSettings(): Settings {
  if (typeof window === "undefined") return defaultSettings;
  try {
    const raw = localStorage.getItem("faceflow-settings");
    if (!raw) return defaultSettings;
    const saved = JSON.parse(raw) as Settings & { driveParentId?: string };
    delete saved.driveParentId;
    return { ...defaultSettings, ...saved };
  } catch {
    return defaultSettings;
  }
}

export const useFaceFlow = create<FaceState>((set, get) => ({
  tab: "dashboard",
  settings: defaultSettings,
  photos: [],
  people: [],
  activity: [],
  selectedPhotoId: null,
  selectedPersonId: null,
  mergeOpen: false,
  splitMode: false,
  splitSelection: [],
  onboarded: true,
  banner: null,
  toasts: [],
  driveConnected: false,
  uploadRunning: false,
  uploadLog: [],
  uploadDone: 0,
  uploadTotal: 0,
  mlRunning: false,
  mlProgress: null,
  mlReady: true,
  driveLinks: {},
  faceAssignments: {},
  roster: emptyRoster(),
  photoFilter: "all",
  photoQuery: "",
  checkedIds: {},
  booted: false,
  setTab: (tab) => set({ tab }),
  patchSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    localStorage.setItem("faceflow-settings", JSON.stringify(settings));
    const root = document.documentElement;
    const mode =
      settings.theme === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : settings.theme;
    root.classList.remove("dark", "light");
    root.classList.add(mode);
  },
  dismissOnboarding: () => {
    localStorage.setItem("faceflow-onboarded", "1");
    set({ onboarded: true });
  },
  toast: (message, undo) => {
    const id = crypto.randomUUID();
    set({ toasts: [...get().toasts, { id, message, undo }] });
    setTimeout(() => get().dismissToast(id), undo ? 5000 : 3000);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((item) => item.id !== id) }),
  selectPhoto: (id) => set({ selectedPhotoId: id }),
  selectPerson: (id) => set({ selectedPersonId: id, splitMode: false, splitSelection: [], mergeOpen: false }),
  setMergeOpen: (open) => set({ mergeOpen: open }),
  setSplitMode: (on) => set({ splitMode: on, splitSelection: [] }),
  toggleSplit: (photoId) => {
    const current = get().splitSelection;
    set({
      splitSelection: current.includes(photoId)
        ? current.filter((id) => id !== photoId)
        : [...current, photoId],
    });
  },
  hydrate: async (force = false) => {
    if (!force && (hydrateStarted || get().booted)) return;
    hydrateStarted = true;
    const settings = readSettings();
    const onboarded = localStorage.getItem("faceflow-onboarded") === "1";
    set({ settings, onboarded, driveLinks: readDriveLinks(), faceAssignments: readFaceAssignments() });
    get().patchSettings(settings);
    await get().fillImmichKey();
    try {
      const [data, driveLinks, loadedRoster, faceAssignments] = await Promise.all([
        loadPipeline(settings),
        loadDriveLinks(),
        loadRoster(),
        loadFaceAssignments(),
      ]);
      const saved = readProgress();
      const roster = sanitizeRoster(loadedRoster);
      if (saved) {
        const sampleNames = new Map(data.people.map((person) => [person.id, person.name]));
        let changed = false;
        for (const [id, name] of Object.entries(saved.names)) {
          if (roster.names[id] === undefined && name !== sampleNames.get(id)) {
            roster.names[id] = name;
            changed = true;
          }
        }
        if (changed) persistRoster(roster);
      }
      const uploadedIds = new Set(saved?.uploadedIds || []);
      const people = applyRoster(data.people, roster);
      const memberIds = new Set(people.map((person) => person.id));
      const photos = data.photos.map((photo) => ({
        ...photo,
        uploaded: saved ? uploadedIds.has(photo.id) : photo.uploaded,
        faces: facesWithAssignments(photo, faceAssignments, memberIds),
      }));
      if (get().uploadRunning) return;
      set({
        photos,
        people,
        roster,
        activity: data.activity,
        banner: null,
        booted: true,
        mlReady: readMlReady(),
        driveLinks,
        faceAssignments,
      });
    } catch (error) {
      set({ banner: error instanceof Error ? error.message : "Immich is unreachable", booted: true, mlReady: readMlReady() });
    }
  },
  importPhotos: (files) => {
    const chosen = files.filter(isJpeg);
    if (chosen.length === 0) {
      get().toast("Choose JPG photos");
      return;
    }
    stopUpload = true;
    if (uploadTimer) clearTimeout(uploadTimer);
    releasePhotoUrls(get().photos);
    const photos: Photo[] = chosen.map((file) => ({
      id: crypto.randomUUID(),
      filename: file.name,
      src: URL.createObjectURL(file),
      createdAt: new Date(file.lastModified || Date.now()).toISOString(),
      uploaded: false,
      faces: [],
    }));
    set({
      photos,
      selectedPhotoId: null,
      splitSelection: [],
      uploadRunning: false,
      uploadLog: [],
      uploadDone: 0,
      uploadTotal: 0,
      checkedIds: {},
      mlReady: false,
      tab: "photos",
      activity: pushActivity(get().activity, `Imported ${photos.length} photos`),
    });
    writeProgress(photos, get().people);
    writeMlReady(false);
    const skipped = files.length - chosen.length;
    get().toast(skipped ? `Imported ${photos.length} JPG photos` : `Imported ${photos.length} photos`);
  },
  rerunMl: async () => {
    if (get().mlRunning) return;
    const photos = get().photos;
    if (photos.length === 0) {
      get().toast("Import photos first");
      return;
    }
    const people = get().people.filter((person) => person.thumb.startsWith("/members/") || person.thumb.startsWith("/api/members/"));
    if (people.length === 0) {
      get().toast("The face database has no portraits");
      return;
    }
    set({ mlRunning: true, mlProgress: "Starting" });
    try {
      for (let index = 0; index < people.length; index += 1) {
        const person = people[index];
        set({ mlProgress: `Faces ${index + 1}/${people.length}` });
        const response = await fetch("/api/ml", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ op: "prepare", id: person.id, thumb: person.thumb }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { message?: string } | null;
          throw new Error(body?.message || "Face engine failed");
        }
      }
      let detected = 0;
      let matched = 0;
      for (let index = 0; index < photos.length; index += 1) {
        const photo = photos[index];
        set({ mlProgress: `Photo ${index + 1}/${photos.length}` });
        const file = await fetch(photo.src).then((response) => response.blob());
        const form = new FormData();
        form.set("image", file, photo.filename);
        const response = await fetch("/api/ml", { method: "POST", body: form });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { message?: string } | null;
          throw new Error(body?.message || "Face engine failed");
        }
        const body = (await response.json()) as {
          faces: Array<{ x: number; y: number; w: number; h: number; personId: string | null }>;
        };
        const faces = body.faces.map((face) => ({
          id: crypto.randomUUID(),
          personId: face.personId,
          x: face.x,
          y: face.y,
          w: face.w,
          h: face.h,
        }));
        detected += faces.length;
        matched += faces.filter((face) => face.personId).length;
        set({
          photos: get().photos.map((item) => (item.id === photo.id ? { ...item, faces } : item)),
        });
      }
      set({
        activity: pushActivity(get().activity, `Recognized ${matched} of ${detected} faces`),
      });
      get().toast(detected === 0 ? "No faces found" : `Recognized ${matched} of ${detected} faces`);
      writeMlReady(true);
      set({ mlReady: true });
    } catch (error) {
      get().toast(error instanceof Error ? error.message : "Face recognition failed");
    } finally {
      set({ mlRunning: false, mlProgress: null });
    }
  },
  namePerson: (id, name) => {
    const previous = get().people.find((person) => person.id === id)?.name || "";
    if (previous === name) return;
    const roster = persistRoster({
      ...get().roster,
      names: { ...get().roster.names, [id]: name },
      added: get().roster.added.map((person) => (person.id === id ? { ...person, name } : person)),
    });
    set({
      roster,
      people: get().people.map((person) => (person.id === id ? { ...person, name } : person)),
      activity: pushActivity(get().activity, name ? `Named '${name}'` : "Cleared a name"),
    });
    void savePersonName(get().settings, id, name).catch((error: Error) => {
      get().toast(error.message);
    });
    writeProgress(get().photos, get().people);
    get().toast(name ? "Name saved" : "Name cleared", () => get().undoName(id, previous));
  },
  addPerson: async (name, file) => {
    const trimmed = name.trim();
    if (!trimmed) {
      get().toast("Enter a name");
      return false;
    }
    if (file && !isJpeg(file)) {
      get().toast("Choose a JPG portrait");
      return false;
    }
    const id = crypto.randomUUID();
    const portraits = { ...get().roster.portraits };
    let thumb = "";
    if (file) {
      const form = new FormData();
      form.set("id", id);
      form.set("image", file);
      const response = await fetch("/api/members", { method: "POST", body: form });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        get().toast(body?.message || "Could not save the portrait");
        return false;
      }
      thumb = `/api/members/${id}`;
      portraits[id] = true;
    }
    const now = new Date().toISOString();
    const person: Person = { id, name: trimmed, thumb, firstSeen: now, lastSeen: now };
    const roster = persistRoster({
      ...get().roster,
      names: { ...get().roster.names, [id]: trimmed },
      added: [...get().roster.added, person],
      portraits,
    });
    set({
      roster,
      people: [...get().people, person],
      selectedPersonId: id,
      activity: pushActivity(get().activity, `Added '${trimmed}'`),
    });
    get().toast("Member added");
    return true;
  },
  changePortrait: async (id, file) => {
    if (!get().people.some((person) => person.id === id)) return false;
    if (!isJpeg(file)) {
      get().toast("Choose a JPG portrait");
      return false;
    }
    const form = new FormData();
    form.set("id", id);
    form.set("image", file);
    const response = await fetch("/api/members", { method: "POST", body: form });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      get().toast(body?.message || "Could not save the portrait");
      return false;
    }
    const thumb = `/api/members/${id}`;
    const portraits = { ...get().roster.portraits, [id]: true as const };
    const roster = persistRoster({
      ...get().roster,
      portraits,
      added: get().roster.added.map((person) => (person.id === id ? { ...person, thumb } : person)),
    });
    set({
      roster,
      people: get().people.map((person) => (person.id === id ? { ...person, thumb: `${thumb}?v=${Date.now()}` } : person)),
    });
    get().toast("Photo updated");
    return true;
  },
  nameAll: () => {
    const unnamed = get().people.filter((person) => !person.name.trim());
    const people = get().people.map((person) => {
      const index = unnamed.findIndex((item) => item.id === person.id);
      return index === -1 ? person : { ...person, name: `Person ${index + 1}` };
    });
    const names = { ...get().roster.names };
    for (const person of people) names[person.id] = person.name;
    const roster = persistRoster({
      ...get().roster,
      names,
      added: get().roster.added.map((person) => ({ ...person, name: names[person.id] ?? person.name })),
    });
    set({
      roster,
      people,
      activity: pushActivity(get().activity, `Named ${unnamed.length} people`),
    });
    writeProgress(get().photos, people);
    get().toast("Names saved");
  },
  undoName: (id, previous) => {
    const roster = persistRoster({
      ...get().roster,
      names: { ...get().roster.names, [id]: previous },
      added: get().roster.added.map((person) => (person.id === id ? { ...person, name: previous } : person)),
    });
    set({
      roster,
      people: get().people.map((person) => (person.id === id ? { ...person, name: previous } : person)),
    });
    writeProgress(get().photos, get().people);
    void savePersonName(get().settings, id, previous).catch(() => undefined);
  },
  mergeInto: (targetId) => {
    const sourceId = get().selectedPersonId;
    if (!sourceId || sourceId === targetId) return;
    const source = get().people.find((person) => person.id === sourceId);
    const target = get().people.find((person) => person.id === targetId);
    const roster = persistRoster(dropId(get().roster, sourceId));
    set({
      roster,
      photos: get().photos.map((photo) => ({
        ...photo,
        faces: photo.faces.map((face) => (face.personId === sourceId ? { ...face, personId: targetId } : face)),
      })),
      people: get().people.filter((person) => person.id !== sourceId),
      selectedPersonId: targetId,
      mergeOpen: false,
      activity: pushActivity(
        get().activity,
        `Merged ${source?.name || "Unnamed"} into ${target?.name || "Unnamed"}`,
      ),
    });
    get().setDriveLink(sourceId, "");
    get().toast("People merged");
  },
  splitSelected: () => {
    const sourceId = get().selectedPersonId;
    const chosen = new Set(get().splitSelection);
    if (!sourceId || chosen.size === 0) return;
    const id = crypto.randomUUID();
    const created: Person = {
      id,
      name: "",
      thumb: get().photos.find((photo) => chosen.has(photo.id))?.src || "",
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
    };
    const roster = persistRoster({
      ...get().roster,
      added: [...get().roster.added, created],
    });
    set({
      roster,
      people: [...get().people, created],
      photos: get().photos.map((photo) =>
        chosen.has(photo.id)
          ? {
              ...photo,
              faces: photo.faces.map((face) =>
                face.personId === sourceId ? { ...face, personId: id } : face,
              ),
            }
          : photo,
      ),
      splitMode: false,
      splitSelection: [],
      selectedPersonId: id,
      activity: pushActivity(get().activity, `Split ${chosen.size} photos into a new person`),
    });
    get().toast("New person created");
  },
  assignFace: (photoId, faceId, personId) => {
    const person = get().people.find((item) => item.id === personId);
    const photo = get().photos.find((item) => item.id === photoId);
    const face = photo?.faces.find((item) => item.id === faceId);
    if (!person || !face || face.personId === personId) return;
    const faceAssignments = { ...get().faceAssignments, [`${photoId}:${faceId}`]: personId };
    set({
      faceAssignments,
      photos: get().photos.map((item) =>
        item.id === photoId
          ? { ...item, faces: item.faces.map((box) => (box.id === faceId ? { ...box, personId } : box)) }
          : item,
      ),
      activity: pushActivity(get().activity, `Assigned a face to ${person.name.trim() || "Unnamed"}`),
    });
    persistFaceAssignments(faceAssignments);
    get().toast(`Assigned to ${person.name.trim() || "Unnamed"}`);
  },
  dismissPerson: (id) => {
    const person = get().people.find((item) => item.id === id);
    const roster = persistRoster(dropId(get().roster, id));
    const faceAssignments = { ...get().faceAssignments };
    for (const [key, value] of Object.entries(faceAssignments)) {
      if (value === id) delete faceAssignments[key];
    }
    set({
      roster,
      faceAssignments,
      people: get().people.filter((item) => item.id !== id),
      photos: get().photos.map((photo) => ({
        ...photo,
        faces: photo.faces.map((face) => (face.personId === id ? { ...face, personId: null } : face)),
      })),
      selectedPersonId: null,
      activity: pushActivity(get().activity, `Removed ${person?.name || "an unnamed member"}`),
    });
    get().setDriveLink(id, "");
    persistFaceAssignments(faceAssignments);
    if (person?.thumb.includes(`/api/members/${id}`)) {
      void fetch(`/api/members/${id}`, { method: "DELETE" }).catch(() => undefined);
    }
    get().toast("Member removed");
  },
  fillImmichKey: async () => {
    if (get().settings.apiKey) return;
    const response = await fetch("/api/immich-config").catch(() => null);
    if (!response?.ok) return;
    const body = (await response.json().catch(() => null)) as { apiKey?: string } | null;
    if (!body?.apiKey || get().settings.apiKey) return;
    get().patchSettings({ apiKey: body.apiKey });
  },
  refreshDrive: async () => {
    const response = await fetch("/api/drive").catch(() => null);
    if (!response?.ok) {
      set({ driveConnected: false });
      return;
    }
    const body = (await response.json().catch(() => null)) as { connected?: boolean } | null;
    set({ driveConnected: Boolean(body?.connected) });
  },
  startUpload: async () => {
    if (get().uploadRunning) return;
    if (!get().mlReady || get().mlRunning) {
      get().toast("Re-run ML before uploading");
      return;
    }
    const drive = await fetch("/api/drive")
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null) as { configured?: boolean; connected?: boolean } | null;
    if (!drive?.connected) {
      get().toast(drive?.configured ? "Connect Google Drive in Settings" : "Add a Google client in Settings");
      return;
    }
    const inView = get().photos.filter((photo) => photoInView(photo, get().people, get().photoFilter, get().photoQuery));
    const scoped = inView.filter((photo) => get().checkedIds[photo.id]);
    if (inView.length === 0) {
      get().toast("No photos match this filter");
      return;
    }
    if (scoped.length === 0) {
      get().toast("Check the photos to upload");
      return;
    }
    const pending = scoped.filter((photo) => !photo.uploaded && photo.faces.some((face) => face.personId));
    const missing = peopleMissingDriveLink(get().people, scoped, get().driveLinks);
    const queue = pending.filter((photo) => {
      const personId = photo.faces.find((face) => face.personId)?.personId;
      return Boolean(personId && (get().driveLinks[personId] || "").trim());
    });
    if (queue.length === 0) {
      get().toast(missing.length ? missingDriveMessage(missing) : "Nothing left to upload");
      return;
    }
    stopUpload = false;
    const skipLine: LogLine | null = missing.length
      ? { id: crypto.randomUUID(), at: clock(), text: missingDriveMessage(missing), ok: false }
      : null;
    set({
      uploadRunning: true,
      uploadDone: 0,
      uploadTotal: queue.length,
      uploadLog: skipLine ? [skipLine] : [],
    });
    if (missing.length) get().toast(missingDriveMessage(missing));
    let succeeded = 0;
    for (const photo of queue) {
      if (stopUpload) break;
      const personId = photo.faces.find((face) => face.personId)?.personId;
      const folder = (personId && get().driveLinks[personId]?.trim()) || "";
      if (!folder) {
        set({ uploadDone: get().uploadDone + 1 });
        continue;
      }
      try {
        const fileResponse = await fetch(photo.src);
        if (!fileResponse.ok) throw new Error("Could not read the photo");
        const form = new FormData();
        form.set("file", await fileResponse.blob(), photo.filename);
        form.set("filename", photo.filename);
        form.set("folder", folder);
        const response = await fetch("/api/drive/upload", { method: "POST", body: form });
        const body = (await response.json().catch(() => null)) as { message?: string; skipped?: boolean; folderName?: string } | null;
        if (stopUpload) break;
        if (!response.ok) throw new Error(body?.message || "Upload failed");
        const photos = get().photos.map((item) => (item.id === photo.id ? { ...item, uploaded: true } : item));
        succeeded += 1;
        const folderName = body?.folderName || "Drive";
        set({
          photos,
          uploadDone: get().uploadDone + 1,
          uploadLog: [
            ...get().uploadLog,
            {
              id: crypto.randomUUID(),
              at: clock(),
              text: body?.skipped ? `${photo.filename} is already in ${folderName}` : `Uploaded ${photo.filename} to ${folderName}`,
              ok: true,
            },
          ].slice(-80),
        });
        writeProgress(photos, get().people);
      } catch (error) {
        if (stopUpload) break;
        const message = error instanceof Error ? error.message : "Upload failed";
        set({
          uploadDone: get().uploadDone + 1,
          uploadLog: [...get().uploadLog, { id: crypto.randomUUID(), at: clock(), text: `${photo.filename}: ${message}`, ok: false }].slice(-80),
        });
      }
      const pause = delayFor(get().settings.uploadSpeed);
      if (pause > 0 && !stopUpload) {
        await new Promise((resolve) => {
          uploadTimer = setTimeout(resolve, pause);
        });
      }
    }
    if (stopUpload) {
      set({ uploadRunning: false });
      return;
    }
    const uploadedNow = queue.filter((item) => get().photos.find((photo) => photo.id === item.id)?.uploaded);
    const checkedIds = { ...get().checkedIds };
    for (const item of uploadedNow) delete checkedIds[item.id];
    set({
      uploadRunning: false,
      mlReady: succeeded > 0 ? false : get().mlReady,
      checkedIds,
      activity: pushActivity(get().activity, `Uploaded ${succeeded} of ${queue.length} photos to Drive`),
    });
    writeProgress(get().photos, get().people);
    if (succeeded > 0) writeMlReady(false);
    get().toast(succeeded ? `Uploaded ${succeeded} of ${queue.length} to Drive` : "Upload failed");
  },
  cancelUpload: () => {
    if (!get().uploadRunning) return;
    stopUpload = true;
    if (uploadTimer) clearTimeout(uploadTimer);
    get().toast("Upload cancelled");
  },
  clearBanner: () => set({ banner: null }),
  clearUploadResult: () => {
    if (get().uploadRunning) return;
    set({ uploadLog: [], uploadDone: 0, uploadTotal: 0 });
  },
  setDriveLink: (id, link) => {
    const driveLinks = { ...get().driveLinks };
    const value = link.trim();
    if (value) driveLinks[id] = value;
    else delete driveLinks[id];
    set({ driveLinks });
    persistDriveLinks(driveLinks);
  },
  setPhotoFilter: (photoFilter) => set({ photoFilter }),
  setPhotoQuery: (photoQuery) => set({ photoQuery }),
  togglePhotoCheck: (id) => {
    const checkedIds = { ...get().checkedIds };
    if (checkedIds[id]) delete checkedIds[id];
    else checkedIds[id] = true;
    set({ checkedIds });
  },
  checkPhotos: (ids) => {
    const checkedIds = { ...get().checkedIds };
    for (const id of ids) checkedIds[id] = true;
    set({ checkedIds });
  },
  uncheckPhotos: (ids) => {
    const checkedIds = { ...get().checkedIds };
    for (const id of ids) delete checkedIds[id];
    set({ checkedIds });
  },
}));
