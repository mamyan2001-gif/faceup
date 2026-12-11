"use client";

import { Button } from "@/components/ui/button";
import { photoInView } from "@/lib/people";
import { useFaceFlow } from "@/lib/store";
import { CloudUpload, FolderInput, ScanSearch } from "lucide-react";
import { useEffect, useRef } from "react";

export function QuickActions() {
  const importPhotos = useFaceFlow((state) => state.importPhotos);
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <input
        ref={fileInput}
        type="file"
        accept=".jpg,.jpeg,image/jpeg"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (files.length > 0) importPhotos(files);
        }}
      />
      <Button className="bg-[#2f8fd4] text-white" onClick={() => fileInput.current?.click()}>
        <FolderInput className="h-4 w-4" /> Import Photos
      </Button>
    </div>
  );
}

export function MainActions() {
  const rerunMl = useFaceFlow((state) => state.rerunMl);
  const mlRunning = useFaceFlow((state) => state.mlRunning);
  const mlProgress = useFaceFlow((state) => state.mlProgress);
  const startUpload = useFaceFlow((state) => state.startUpload);
  const cancelUpload = useFaceFlow((state) => state.cancelUpload);
  const uploadRunning = useFaceFlow((state) => state.uploadRunning);
  const mlReady = useFaceFlow((state) => state.mlReady);
  const driveConnected = useFaceFlow((state) => state.driveConnected);
  const refreshDrive = useFaceFlow((state) => state.refreshDrive);
  const photos = useFaceFlow((state) => state.photos);
  const people = useFaceFlow((state) => state.people);
  const checkedIds = useFaceFlow((state) => state.checkedIds);
  const photoFilter = useFaceFlow((state) => state.photoFilter);
  const photoQuery = useFaceFlow((state) => state.photoQuery);
  const hasChecked = photos.some((photo) => checkedIds[photo.id] && photoInView(photo, people, photoFilter, photoQuery));
  useEffect(() => {
    void refreshDrive();
  }, [refreshDrive]);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Button size="lg" variant="quiet" className="w-full" disabled={mlRunning} onClick={() => void rerunMl()}>
        <ScanSearch className="h-5 w-5" /> {mlRunning ? mlProgress || "Recognizing" : "Re-run ML"}
      </Button>
      <Button
        size="lg"
        variant="quiet"
        className="w-full"
        disabled={mlRunning || (!uploadRunning && (!driveConnected || !hasChecked || !mlReady))}
        onClick={() => (uploadRunning ? cancelUpload() : void startUpload())}
      >
        <CloudUpload className="h-5 w-5" /> {uploadRunning ? "Cancel upload" : "Upload to Drive"}
      </Button>
    </div>
  );
}
