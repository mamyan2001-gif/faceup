import { fetchLibrary, ping, renamePerson } from "@/lib/immich";
import { SAMPLE } from "@/lib/mock-data";
import type { PipelineSnapshot, Settings } from "@/types";

export async function loadPipeline(settings: Settings): Promise<PipelineSnapshot> {
  if (settings.mockMode) {
    return {
      photos: SAMPLE.photos.map((photo) => ({ ...photo, faces: photo.faces.map((face) => ({ ...face })) })),
      people: SAMPLE.people.map((person) => ({ ...person })),
      activity: SAMPLE.activity.map((item) => ({ ...item })),
    };
  }
  const live = await fetchLibrary(settings);
  return {
    ...live,
    activity: [
      {
        id: "live-1",
        at: new Date().toISOString(),
        message: `Loaded ${live.photos.length} photos from Immich`,
      },
    ],
  };
}

export async function testImmich(settings: Settings) {
  if (settings.mockMode) return "Sample library ready";
  await ping(settings);
  return "Connected to Immich";
}

export async function savePersonName(settings: Settings, id: string, name: string) {
  if (!settings.mockMode) await renamePerson(settings, id, name);
}
