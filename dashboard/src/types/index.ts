export type TabId = "dashboard" | "photos" | "people";

export type StageId = "import" | "cluster" | "name" | "upload";

export type ThemeMode = "dark" | "light" | "system";

export type UploadSpeed = "fast" | "steady" | "safe";

export type PersonStatus = "uploaded" | "pending" | "idle";

export interface FaceBox {
  id: string;
  personId: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Photo {
  id: string;
  filename: string;
  src: string;
  createdAt: string;
  faces: FaceBox[];
  uploaded: boolean;
}

export interface Person {
  id: string;
  name: string;
  thumb: string;
  firstSeen: string;
  lastSeen: string;
}

export interface Activity {
  id: string;
  at: string;
  message: string;
}

export interface Settings {
  immichUrl: string;
  apiKey: string;
  threshold: number;
  uploadSpeed: UploadSpeed;
  theme: ThemeMode;
  mockMode: boolean;
}

export interface LogLine {
  id: string;
  at: string;
  text: string;
  ok: boolean;
}

export interface PipelineSnapshot {
  photos: Photo[];
  people: Person[];
  activity: Activity[];
}
