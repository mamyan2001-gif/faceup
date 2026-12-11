"use client";

import { EmptyState } from "@/components/shared/EmptyState";
import { FilterBar } from "@/components/photos/FilterBar";
import { PhotoCard } from "@/components/photos/PhotoCard";
import { PhotoDialog } from "@/components/photos/PhotoDialog";
import { photoInView } from "@/lib/people";
import { useFaceFlow } from "@/lib/store";
import { ImageOff } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const COLUMNS = 5;
const ROWS = 20;
const PAGE_SIZE = COLUMNS * ROWS;

export function PhotoGrid() {
  const photos = useFaceFlow((state) => state.photos);
  const people = useFaceFlow((state) => state.people);
  const selectedId = useFaceFlow((state) => state.selectedPhotoId);
  const selectPhoto = useFaceFlow((state) => state.selectPhoto);
  const setTab = useFaceFlow((state) => state.setTab);
  const filter = useFaceFlow((state) => state.photoFilter);
  const query = useFaceFlow((state) => state.photoQuery);
  const setFilter = useFaceFlow((state) => state.setPhotoFilter);
  const setQuery = useFaceFlow((state) => state.setPhotoQuery);
  const checkedIds = useFaceFlow((state) => state.checkedIds);
  const togglePhotoCheck = useFaceFlow((state) => state.togglePhotoCheck);
  const checkPhotos = useFaceFlow((state) => state.checkPhotos);
  const uncheckPhotos = useFaceFlow((state) => state.uncheckPhotos);
  const [page, setPage] = useState(1);
  const gridRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(
    () => photos.filter((photo) => photoInView(photo, people, filter, query)),
    [filter, people, photos, query],
  );

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = visible.slice(start, start + PAGE_SIZE);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function showPage(next: number) {
    setPage(next);
    gridRef.current?.scrollIntoView({ block: "start" });
  }

  if (photos.length === 0) {
    return (
      <EmptyState
        icon={ImageOff}
        title="No photos yet"
        body="Import a library from Immich to see faces, clusters, and upload progress."
        action="Get started"
        onAction={() => setTab("dashboard")}
      />
    );
  }

  return (
    <div className="space-y-4">
      <FilterBar
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setPage(1);
        }}
        query={query}
        onQuery={(value) => {
          setQuery(value);
          setPage(1);
        }}
        onCheckAll={() => checkPhotos(visible.map((photo) => photo.id))}
        onUncheckAll={() => uncheckPhotos(visible.map((photo) => photo.id))}
        canCheckAll={visible.some((photo) => !checkedIds[photo.id])}
        canUncheckAll={visible.some((photo) => checkedIds[photo.id])}
      />
      <div ref={gridRef} className="grid grid-cols-5 gap-2 scroll-mt-28">
        {pageItems.map((photo, index) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            index={index}
            checked={Boolean(checkedIds[photo.id])}
            onOpen={() => selectPhoto(photo.id)}
            onToggle={() => togglePhotoCheck(photo.id)}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-mute">
        <span>
          {visible.length === 0
            ? "No matching photos"
            : `${start + 1}–${start + pageItems.length} of ${visible.length} · ${visible.filter((photo) => checkedIds[photo.id]).length} checked`}
        </span>
        <div className="flex items-center gap-2">
          <Button variant="quiet" disabled={currentPage <= 1} onClick={() => showPage(currentPage - 1)}>
            Previous
          </Button>
          <span>
            Page {currentPage} of {pageCount}
          </span>
          <Button variant="quiet" disabled={currentPage >= pageCount} onClick={() => showPage(currentPage + 1)}>
            Next
          </Button>
        </div>
      </div>
      <PhotoDialog photo={photos.find((photo) => photo.id === selectedId) || null} />
    </div>
  );
}
