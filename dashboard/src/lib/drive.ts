import type { Settings } from "@/types";

export function delayFor(speed: Settings["uploadSpeed"]) {
  if (speed === "fast") return 40;
  if (speed === "safe") return 500;
  return 100;
}
