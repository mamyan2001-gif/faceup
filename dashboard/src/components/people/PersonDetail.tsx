"use client";

import { MergeDialog } from "@/components/people/MergeDialog";
import { SplitDialog } from "@/components/people/SplitDialog";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { displayName, photosFor } from "@/lib/people";
import { useFaceFlow } from "@/lib/store";
import { formatWhen } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

export function PersonDetail() {
  const personId = useFaceFlow((state) => state.selectedPersonId);
  const people = useFaceFlow((state) => state.people);
  const photos = useFaceFlow((state) => state.photos);
  const selectPerson = useFaceFlow((state) => state.selectPerson);
  const namePerson = useFaceFlow((state) => state.namePerson);
  const setMerge = useFaceFlow((state) => state.setMergeOpen);
  const setSplit = useFaceFlow((state) => state.setSplitMode);
  const splitMode = useFaceFlow((state) => state.splitMode);
  const dismissPerson = useFaceFlow((state) => state.dismissPerson);
  const changePortrait = useFaceFlow((state) => state.changePortrait);
  const startUpload = useFaceFlow((state) => state.startUpload);
  const mlReady = useFaceFlow((state) => state.mlReady);
  const mlRunning = useFaceFlow((state) => state.mlRunning);
  const person = people.find((item) => item.id === personId);
  const owned = person ? photosFor(photos, person.id) : [];
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const portraitInput = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(null), [personId]);

  return (
    <AnimatePresence>
      {person ? (
        <motion.aside
          key={person.id}
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="fixed bottom-0 right-0 top-0 z-30 w-full max-w-[400px] overflow-auto border-l border-line bg-surface p-6 shadow-card"
        >
          <div className="flex justify-end">
            <button className="text-sm text-mute" onClick={() => selectPerson(null)}>
              Close
            </button>
          </div>
          <Avatar className="mx-auto mt-2 h-28 w-28" src={person.thumb} alt={displayName(person)} />
          <input
            value={draft ?? person.name}
            placeholder="Name"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => {
              namePerson(person.id, event.target.value.trim());
              setDraft(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") (event.target as HTMLInputElement).blur();
            }}
            className="mt-4 w-full rounded-control border border-line bg-canvas px-3 py-2 text-center text-lg font-medium outline-none"
          />
          <input
            ref={portraitInput}
            type="file"
            accept=".jpg,.jpeg,image/jpeg"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void changePortrait(person.id, file);
            }}
          />
          <Button variant="quiet" className="mt-3 w-full" onClick={() => portraitInput.current?.click()}>
            Change photo
          </Button>
          <dl className="mt-6 grid grid-cols-3 gap-2 text-center text-sm">
            <div>
              <dt className="text-mute">Photos</dt>
              <dd className="font-semibold">{owned.length}</dd>
            </div>
            <div>
              <dt className="text-mute">First seen</dt>
              <dd className="font-semibold">{formatWhen(person.firstSeen)}</dd>
            </div>
            <div>
              <dt className="text-mute">Last seen</dt>
              <dd className="font-semibold">{formatWhen(person.lastSeen)}</dd>
            </div>
          </dl>
          <div className="mt-6">
            {splitMode ? (
              <SplitDialog photos={owned} />
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {owned.slice(0, 12).map((photo) => (
                  <img key={photo.id} src={photo.src} alt={photo.filename} className="aspect-square rounded-control object-cover" />
                ))}
              </div>
            )}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2">
            <Button variant="quiet" onClick={() => setMerge(true)}>
              Merge with…
            </Button>
            <Button variant="quiet" onClick={() => setSplit(!splitMode)}>
              Split
            </Button>
            <Button variant="quiet" disabled={!mlReady || mlRunning} onClick={startUpload}>
              Upload to Drive
            </Button>
            <Button variant="danger" onClick={() => setConfirm(true)}>
              Remove
            </Button>
          </div>
          <MergeDialog />
          <Dialog open={confirm} onOpenChange={setConfirm}>
            <DialogContent title="Remove member" className="max-w-sm">
              <h2 className="text-lg font-semibold">Remove {displayName(person)}?</h2>
              <p className="mt-2 text-sm text-mute">This member leaves the People list. Photos stay in the library.</p>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="quiet" onClick={() => setConfirm(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    dismissPerson(person.id);
                    setConfirm(false);
                  }}
                >
                  Remove
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
