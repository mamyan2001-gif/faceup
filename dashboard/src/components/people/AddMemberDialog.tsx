"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useFaceFlow } from "@/lib/store";
import { useState } from "react";

export function AddMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const addPerson = useFaceFlow((state) => state.addPerson);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  function close() {
    if (saving) return;
    setName("");
    setFile(null);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent title="Add member" className="max-w-md">
        <h2 className="text-lg font-semibold">Add member</h2>
        <label className="mt-4 block text-sm text-mute">
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Full name"
            className="mt-1 h-10 w-full rounded-control border border-line bg-canvas px-3 text-ink"
          />
        </label>
        <label className="mt-3 block text-sm text-mute">
          Portrait JPG
          <input
            type="file"
            accept=".jpg,.jpeg,image/jpeg"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            className="mt-1 block w-full text-sm text-ink"
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="quiet" onClick={close}>
            Cancel
          </Button>
          <Button
            className="bg-[#2f8fd4] text-white"
            disabled={saving || !name.trim()}
            onClick={() => {
              setSaving(true);
              void addPerson(name, file).then((saved) => {
                setSaving(false);
                if (saved) {
                  setName("");
                  setFile(null);
                  onOpenChange(false);
                }
              });
            }}
          >
            {saving ? "Saving" : "Add member"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
