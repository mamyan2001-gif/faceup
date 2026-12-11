"use client";

import { FaceOverlay } from "@/components/photos/FaceOverlay";
import { Badge } from "@/components/ui/badge";
import type { Photo } from "@/types";
import { motion } from "framer-motion";
import { useState } from "react";

export function PhotoCard({
  photo,
  index,
  checked,
  onOpen,
  onToggle,
}: {
  photo: Photo;
  index: number;
  checked: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  function readSize(image: HTMLImageElement) {
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) return;
    setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
  }

  return (
    <motion.div
      role="button"
      tabIndex={0}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index, 24) * 0.05, ease: "easeOut" }}
      whileHover={{ scale: 1.02 }}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={`group relative block w-full overflow-hidden rounded-control border bg-surface text-left shadow-card ${checked ? "border-accent" : "border-line"}`}
    >
      <input
        type="checkbox"
        checked={checked}
        aria-label={`Select ${photo.filename}`}
        onClick={(event) => event.stopPropagation()}
        onChange={onToggle}
        className="absolute left-2 top-2 z-10 h-5 w-5 accent-accent"
      />
      <img
        src={photo.src}
        alt={photo.filename}
        loading="lazy"
        ref={(node) => {
          if (node?.complete) readSize(node);
        }}
        onLoad={(event) => readSize(event.currentTarget)}
        className="aspect-square w-full bg-canvas object-cover"
      />
      <FaceOverlay faces={photo.faces} imageWidth={size.width} imageHeight={size.height} />
      <Badge className="absolute right-2 top-2 bg-canvas/90 opacity-0 transition duration-200 group-hover:opacity-100">
        {photo.faces.length === 1 ? "1 face" : `${photo.faces.length} faces`}
      </Badge>
    </motion.div>
  );
}
