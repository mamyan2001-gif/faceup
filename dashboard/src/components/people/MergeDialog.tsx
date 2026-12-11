"use client";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { displayName } from "@/lib/people";
import { useFaceFlow } from "@/lib/store";
import { motion } from "framer-motion";
import { useState } from "react";

export function MergeDialog() {
  const open = useFaceFlow((state) => state.mergeOpen);
  const setOpen = useFaceFlow((state) => state.setMergeOpen);
  const people = useFaceFlow((state) => state.people);
  const sourceId = useFaceFlow((state) => state.selectedPersonId);
  const mergeInto = useFaceFlow((state) => state.mergeInto);
  const source = people.find((person) => person.id === sourceId);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const target = people.find((person) => person.id === targetId);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setTargetId(null);
          setMerging(false);
        }
      }}
    >
      <DialogContent title="Merge people" className="max-w-lg">
        <h2 className="text-lg font-semibold">Merge with</h2>
        <p className="mt-1 text-sm text-mute">Choose who should keep the photos.</p>
        <div className="mt-4 grid max-h-64 grid-cols-3 gap-3 overflow-auto">
          {people
            .filter((person) => person.id !== sourceId)
            .map((person) => (
              <button
                key={person.id}
                onClick={() => setTargetId(person.id)}
                className={`rounded-card border p-2 ${targetId === person.id ? "border-accent" : "border-line"}`}
              >
                <Avatar className="mx-auto h-12 w-12" src={person.thumb} alt={displayName(person)} />
                <p className="mt-1 truncate text-xs">{displayName(person)}</p>
              </button>
            ))}
        </div>
        {source && target ? (
          <div className="relative mt-6 flex h-16 items-center justify-center">
            <motion.div animate={merging ? { x: 28 } : { x: 0 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
              <Avatar className="h-12 w-12" src={source.thumb} alt={displayName(source)} />
            </motion.div>
            <motion.div
              className="absolute"
              animate={merging ? { x: -28 } : { x: 48 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
            >
              <Avatar className="h-12 w-12" src={target.thumb} alt={displayName(target)} />
            </motion.div>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end">
          <Button
            disabled={!targetId}
            onClick={() => {
              if (!targetId) return;
              setMerging(true);
              window.setTimeout(() => {
                mergeInto(targetId);
                setMerging(false);
                setTargetId(null);
              }, 450);
            }}
          >
            Confirm merge
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
