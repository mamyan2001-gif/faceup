"use client";

import { Card } from "@/components/ui/card";
import { useFaceFlow } from "@/lib/store";
import { Camera, Check, Cloud, ScanFace, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { photosFor } from "@/lib/people";

const rememberedCounts = new Map<string, number>();

function CountUp({ value, name }: { value: number; name: string }) {
  const [shown, setShown] = useState(() => rememberedCounts.get(name) ?? 0);
  useEffect(() => {
    const from = rememberedCounts.get(name) ?? 0;
    if (from === value) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 800);
      const next = Math.round(from + (value - from) * (1 - Math.pow(1 - t, 3)));
      rememberedCounts.set(name, next);
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [name, value]);
  return <span>{shown}</span>;
}

const ICONS = [Camera, ScanFace, Users, Cloud];

export function StatsRow() {
  const photos = useFaceFlow((state) => state.photos);
  const people = useFaceFlow((state) => state.people);
  const faces = photos.reduce((sum, photo) => sum + photo.faces.length, 0);
  const named = people.filter(
    (person) => person.name.trim() && photos.some((photo) => photo.faces.some((face) => face.personId === person.id)),
  ).length;
  const uploaded = photos.filter((photo) => photo.uploaded).length;
  const stats = [
    { label: "Total Photos", value: photos.length },
    { label: "Faces Detected", value: faces },
    { label: "People Identified", value: named },
    { label: "Uploaded to Drive", value: uploaded },
  ];
  const byPerson = people
    .filter((person) => person.name)
    .map((person) => ({ name: person.name.split(" ")[0], photos: photosFor(photos, person.id).length }));
  const varied = byPerson.some((item) => item.photos !== byPerson[0]?.photos);
  const chart =
    byPerson.length > 16 || !varied
      ? [
          { name: "Uploaded", photos: uploaded },
          { name: "Waiting", photos: Math.max(0, photos.length - uploaded) },
        ]
      : byPerson;

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-4">
        {stats.map((stat, index) => {
          const Icon = ICONS[index];
          const finished = index === 3 && uploaded > 0 && uploaded === photos.filter((photo) => photo.faces.length > 0).length;
          const tone = ["tone-blue", "tone-slate", "tone-green", "tone-red"][index];
          return (
            <Card key={stat.label} className={tone}>
              <div className="flex items-center justify-between text-mute">
                <span className="text-sm">{stat.label}</span>
                <span className="tone-icon relative">
                  <Icon className="h-4 w-4" />
                  {finished ? <Check className="absolute -right-2 -top-2 h-3.5 w-3.5 text-ok" /> : null}
                </span>
              </div>
              <p className="mt-4 text-3xl font-semibold tracking-tight">
                <CountUp name={stat.label} value={stat.value} />
              </p>
            </Card>
          );
        })}
      </div>
      <Card className="h-56">
        <p className="mb-2 text-sm text-mute">{chart === byPerson ? "Photos by person" : "Drive sync"}</p>
        <ResponsiveContainer width="100%" height="80%">
          <BarChart data={chart}>
            <XAxis dataKey="name" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: "rgb(106 168 208 / 0.12)" }}
              contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--text)" }}
            />
            <Bar dataKey="photos" fill="var(--accent-solid)" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
}
