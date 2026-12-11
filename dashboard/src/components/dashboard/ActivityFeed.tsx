"use client";

import { Card } from "@/components/ui/card";
import { useFaceFlow } from "@/lib/store";

export function ActivityFeed() {
  const activity = useFaceFlow((state) => state.activity);
  return (
    <Card>
      <p className="mb-4 text-sm text-mute">Recent activity</p>
      <ul className="space-y-3">
        {activity.slice(0, 10).map((item) => (
          <li key={item.id} className="flex items-baseline justify-between gap-4 text-sm">
            <span>{item.message}</span>
            <time className="shrink-0 text-xs text-mute">
              {new Date(item.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </time>
          </li>
        ))}
      </ul>
    </Card>
  );
}
