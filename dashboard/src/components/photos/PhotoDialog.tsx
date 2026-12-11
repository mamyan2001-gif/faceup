"use client";

import { Avatar } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { displayName } from "@/lib/people";
import { useFaceFlow } from "@/lib/store";
import type { FaceBox, Person, Photo } from "@/types";
import { useEffect, useRef, useState } from "react";

const FACE_GAP = 8;
const FACE_LABEL = 20;
const FACE_MIN = 64;

function faceCapacity(width: number, height: number) {
  if (width < FACE_MIN || height < FACE_MIN) return { columns: 1, slots: 1 };
  const columns = Math.max(1, Math.floor((width + FACE_GAP) / (FACE_MIN + FACE_GAP)));
  const cardWidth = (width - FACE_GAP * (columns - 1)) / columns;
  const rows = Math.max(1, Math.floor((height + FACE_GAP) / (cardWidth + FACE_LABEL + FACE_GAP)));
  return { columns, slots: columns * rows };
}

function FaceCrop({ src, face }: { src: string; face: FaceBox }) {
  const [frame, setFrame] = useState<{ width: string; left: string; top: string } | null>(null);

  function place(image: HTMLImageElement) {
    const imageWidth = image.naturalWidth;
    const imageHeight = image.naturalHeight;
    if (!imageWidth || !imageHeight || face.w <= 0 || face.h <= 0) return;
    const longer = Math.max(face.w * imageWidth, face.h * imageHeight) * 1.25;
    const centerX = face.x + face.w / 2;
    const centerY = face.y + face.h / 2;
    const next = {
      width: `${(imageWidth / longer) * 100}%`,
      left: `${50 - (centerX * imageWidth * 100) / longer}%`,
      top: `${50 - (centerY * imageHeight * 100) / longer}%`,
    };
    setFrame((current) => (current && current.width === next.width && current.left === next.left && current.top === next.top ? current : next));
  }

  return (
    <div className="relative aspect-square overflow-hidden rounded-card border border-line bg-canvas">
      <img
        src={src}
        alt=""
        ref={(node) => {
          if (node?.complete) place(node);
        }}
        onLoad={(event) => place(event.currentTarget)}
        className="absolute max-w-none"
        style={frame ?? { visibility: "hidden" }}
      />
    </div>
  );
}

function FaceTile({
  photo,
  face,
  people,
  picking,
  onPick,
}: {
  photo: Photo;
  face: FaceBox;
  people: Person[];
  picking: boolean;
  onPick: () => void;
}) {
  const person = people.find((item) => item.id === face.personId);
  return (
    <div className={picking ? "rounded-card ring-2 ring-accent" : undefined}>
      <FaceCrop src={photo.src} face={face} />
      <button
        type="button"
        onClick={onPick}
        className={`mt-1 h-4 w-full truncate text-left text-xs underline decoration-dotted underline-offset-2 ${picking ? "text-accent" : "text-mute hover:text-ink"}`}
      >
        {person ? displayName(person) : "Unknown"}
      </button>
    </div>
  );
}

export function PhotoDialog({ photo }: { photo: Photo | null }) {
  const people = useFaceFlow((state) => state.people);
  const selectPhoto = useFaceFlow((state) => state.selectPhoto);
  const assignFace = useFaceFlow((state) => state.assignFace);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const boxObserver = useRef<ResizeObserver | null>(null);

  function attachBox(node: HTMLDivElement | null) {
    boxObserver.current?.disconnect();
    boxObserver.current = null;
    if (!node) return;
    const read = () => {
      const width = Math.floor(node.clientWidth);
      const height = Math.floor(node.clientHeight);
      setBox((current) => (current.width === width && current.height === height ? current : { width, height }));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    boxObserver.current = observer;
  }

  useEffect(() => {
    setPickingId(null);
    setQuery("");
    setShowAll(false);
  }, [photo?.id]);

  useEffect(() => () => boxObserver.current?.disconnect(), []);

  const needle = query.trim().toLowerCase();
  const matches = people
    .filter((person) => !needle || displayName(person).toLowerCase().includes(needle))
    .sort((left, right) => displayName(left).localeCompare(displayName(right)));
  const faces = photo?.faces ?? [];
  const measured = box.width >= FACE_MIN && box.height >= FACE_MIN;
  const { columns, slots } = measured ? faceCapacity(box.width, box.height) : { columns: 4, slots: 4 };
  const hiddenCount = faces.length > slots ? faces.length - (slots - 1) : 0;
  const shown = hiddenCount > 0 ? faces.slice(0, slots - 1) : faces;
  const hiddenPicking = hiddenCount > 0 && shown.every((face) => face.id !== pickingId) && faces.some((face) => face.id === pickingId);

  function chooseFace(faceId: string) {
    setShowAll(false);
    setPickingId((current) => (current === faceId ? null : faceId));
    setQuery("");
  }

  return (
    <Dialog open={Boolean(photo)} onOpenChange={(open) => !open && selectPhoto(null)}>
      {photo ? (
        <DialogContent title={photo.filename} className="max-w-4xl">
          <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
            <img src={photo.src} alt={photo.filename} className="w-full rounded-card object-cover" />
            <div className="md:relative md:min-h-0">
              <div className="relative flex min-h-0 flex-1 flex-col md:absolute md:inset-0">
              <h2 className="text-lg font-semibold">{photo.filename}</h2>
              <p className="mt-1 text-sm text-mute">
                {photo.faces.length === 1 ? "1 face" : `${photo.faces.length} faces`}
              </p>
              <div
                ref={attachBox}
                className={pickingId ? "mt-4 h-48 shrink-0 overflow-hidden" : "mt-4 h-48 shrink-0 overflow-hidden md:h-auto md:min-h-0 md:flex-1"}
              >
                <div
                  className="grid content-start"
                  style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: FACE_GAP }}
                >
                  {shown.map((face) => (
                    <FaceTile
                      key={face.id}
                      photo={photo}
                      face={face}
                      people={people}
                      picking={pickingId === face.id}
                      onPick={() => chooseFace(face.id)}
                    />
                  ))}
                  {hiddenCount > 0 ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAll((open) => !open)}
                        className={`flex aspect-square w-full items-center justify-center rounded-card border border-line bg-canvas text-sm font-medium ${hiddenPicking ? "ring-2 ring-accent" : ""}`}
                      >
                        +{hiddenCount}
                      </button>
                      <span className="mt-1 block h-4" />
                    </div>
                  ) : null}
                </div>
              </div>
              {pickingId ? (
                <div className="mt-4 flex min-h-0 flex-1 flex-col rounded-card border border-line bg-canvas p-3">
                  <p className="text-sm font-medium">Choose member</p>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search members"
                    autoFocus
                    className="mt-2 h-9 w-full shrink-0 rounded-control border border-line bg-surface px-3 text-sm outline-none"
                  />
                  <div className="mt-2 max-h-48 min-h-0 flex-1 space-y-1 overflow-auto md:max-h-none">
                    {matches.map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => {
                          assignFace(photo.id, pickingId, person.id);
                          setPickingId(null);
                          setQuery("");
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm hover:bg-surface"
                      >
                        <Avatar className="h-7 w-7" src={person.thumb} alt={displayName(person)} />
                        <span className="truncate">{displayName(person)}</span>
                      </button>
                    ))}
                    {matches.length === 0 ? <p className="px-2 py-1 text-xs text-mute">No members match</p> : null}
                  </div>
                </div>
              ) : null}
              {showAll ? (
                <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[75%] min-h-0 flex-col overflow-hidden rounded-card border border-line bg-surface p-3 shadow-card">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">All faces</p>
                    <button type="button" onClick={() => setShowAll(false)} className="text-xs text-mute hover:text-ink">
                      Close
                    </button>
                  </div>
                  <div className="mt-3 grid min-h-0 flex-1 grid-cols-4 gap-2 overflow-auto">
                    {photo.faces.map((face) => (
                      <FaceTile
                        key={face.id}
                        photo={photo}
                        face={face}
                        people={people}
                        picking={pickingId === face.id}
                        onPick={() => chooseFace(face.id)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              </div>
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
