import type { Person, PersonStatus, Photo } from "@/types";

export function photosFor(photos: Photo[], personId: string) {
  return photos.filter((photo) => photo.faces.some((face) => face.personId === personId));
}

export function personStatus(photos: Photo[], personId: string): PersonStatus {
  const owned = photosFor(photos, personId);
  if (owned.length === 0) return "idle";
  const uploaded = owned.filter((photo) => photo.uploaded).length;
  if (uploaded === 0) return "idle";
  if (uploaded === owned.length) return "uploaded";
  return "pending";
}

export function displayName(person: Person) {
  return person.name.trim() || "Unnamed";
}

export function photoInView(photo: Photo, people: Person[], filter: string, query: string) {
  if (filter === "faces" && photo.faces.length === 0) return false;
  if (filter === "unknown" && !photo.faces.some((face) => !people.some((person) => person.id === face.personId))) return false;
  if (filter === "none" && photo.faces.length > 0) return false;
  if (filter === "group" && photo.faces.length < 3) return false;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const names = photo.faces
    .map((face) => people.find((person) => person.id === face.personId))
    .filter((person): person is Person => Boolean(person))
    .map((person) => displayName(person).toLowerCase());
  return photo.filename.toLowerCase().includes(needle) || names.some((name) => name.includes(needle));
}

export function peopleMissingDriveLink(people: Person[], photos: Photo[], driveLinks: Record<string, string>) {
  const missing = new Map<string, string>();
  for (const photo of photos) {
    if (photo.uploaded) continue;
    const personId = photo.faces.find((face) => face.personId)?.personId;
    if (!personId || (driveLinks[personId] || "").trim()) continue;
    const person = people.find((item) => item.id === personId);
    if (person) missing.set(person.id, displayName(person));
  }
  return [...missing.values()];
}

export function missingDriveMessage(names: string[]) {
  if (names.length === 0) return "";
  const shown = names.slice(0, 3).join(", ");
  const rest = names.length > 3 ? ` and ${names.length - 3} more` : "";
  return `No Drive link for ${shown}${rest}. Add a link in Settings before uploading.`;
}
