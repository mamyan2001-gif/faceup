import type { Person, Photo, Settings } from "@/types";

function proxy(settings: Settings, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("x-immich-url", settings.immichUrl);
  headers.set("x-immich-key", settings.apiKey);
  return fetch(`/api/immich/${path.replace(/^\//, "")}`, { ...init, headers });
}

export function thumbSrc(settings: Settings, kind: "people" | "assets", id: string) {
  const params = new URLSearchParams({
    u: settings.immichUrl,
    k: settings.apiKey,
  });
  const path = kind === "people" ? `people/${id}/thumbnail` : `assets/${id}/thumbnail`;
  return `/api/immich/${path}?${params.toString()}`;
}

export async function ping(settings: Settings) {
  const response = await proxy(settings, "server/ping");
  if (!response.ok) {
    throw new Error(`Immich answered HTTP ${response.status}`);
  }
}

export async function fetchLibrary(settings: Settings) {
  const peopleResponse = await proxy(settings, "people?page=1&size=1000&withHidden=true");
  if (!peopleResponse.ok) throw new Error(`People request failed (${peopleResponse.status})`);
  const peopleBody = await peopleResponse.json();
  const rawPeople = (peopleBody.people || []) as Array<{ id: string; name: string; updatedAt?: string }>;

  const search = await proxy(settings, "search/metadata", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ size: 1000 }),
  });
  if (!search.ok) throw new Error(`Library search failed (${search.status})`);
  const searchBody = await search.json();
  const items = (searchBody.assets?.items || []) as Array<{
    id: string;
    originalFileName?: string;
    fileCreatedAt?: string;
  }>;

  const people: Person[] = rawPeople.map((person) => ({
    id: person.id,
    name: person.name || "",
    thumb: thumbSrc(settings, "people", person.id),
    firstSeen: person.updatedAt || new Date().toISOString(),
    lastSeen: person.updatedAt || new Date().toISOString(),
  }));

  const photos: Photo[] = items.map((item) => ({
    id: item.id,
    filename: item.originalFileName || item.id,
    src: thumbSrc(settings, "assets", item.id),
    createdAt: item.fileCreatedAt || new Date().toISOString(),
    faces: [],
    uploaded: false,
  }));

  return { photos, people };
}

export async function renamePerson(settings: Settings, id: string, name: string) {
  const response = await proxy(settings, `people/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error(`Could not rename (${response.status})`);
}
