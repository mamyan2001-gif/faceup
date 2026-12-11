"use client";

import { Progress } from "@/components/ui/progress";
import { useFaceFlow } from "@/lib/store";

export function UploadProgress() {
  const running = useFaceFlow((state) => state.uploadRunning);
  const log = useFaceFlow((state) => state.uploadLog);
  const done = useFaceFlow((state) => state.uploadDone);
  const total = useFaceFlow((state) => state.uploadTotal);
  const clear = useFaceFlow((state) => state.clearUploadResult);
  if (!running && log.length === 0) return null;
  const value = total ? Math.round((done / total) * 100) : 0;
  const label = running ? `Uploading ${done} of ${total}` : done === total ? `Uploaded ${done} of ${total}` : `Stopped at ${done} of ${total}`;
  return (
    <div className="border-b border-line bg-surface px-6 py-3">
      <div className="flex items-center justify-between gap-3 text-sm">
        <p className="font-medium">{label}</p>
        <div className="flex items-center gap-3 text-mute">
          <span>{value}%</span>
          {running ? null : (
            <button className="font-medium text-ink" onClick={clear}>
              Close
            </button>
          )}
        </div>
      </div>
      <Progress className="mt-2" value={value} />
      <ul className="mt-2 max-h-28 space-y-1 overflow-auto text-xs">
        {log.map((line) => (
          <li key={line.id} className={line.ok ? "text-mute" : "text-warn"}>
            {line.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
