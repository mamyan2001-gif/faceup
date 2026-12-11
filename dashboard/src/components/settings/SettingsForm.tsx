"use client";

import { DriveAccount } from "@/components/settings/DriveAccount";
import { DriveLinks } from "@/components/settings/DriveLinks";
import { Instructions } from "@/components/settings/Instructions";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { useFaceFlow } from "@/lib/store";
import * as Slider from "@radix-ui/react-slider";
import type { ThemeMode, UploadSpeed } from "@/types";
import { useEffect, useState } from "react";

export function SettingsForm({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const settings = useFaceFlow((state) => state.settings);
  const patch = useFaceFlow((state) => state.patchSettings);
  const fillImmichKey = useFaceFlow((state) => state.fillImmichKey);
  const [section, setSection] = useState("general");
  useEffect(() => {
    void fillImmichKey();
  }, [fillImmichKey]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Settings" className="max-w-none">
        <h2 className="text-lg font-semibold">Settings</h2>
        <Tabs
          className="mt-4"
          value={section}
          onChange={setSection}
          tabs={[
            { id: "general", label: "General" },
            { id: "drive", label: "Drive" },
            { id: "instructions", label: "Instructions" },
          ]}
        />
        {section === "instructions" ? <Instructions /> : null}
        {section === "drive" ? (
          <>
            <DriveAccount />
            <h3 className="mt-8 text-sm font-semibold">Member folders</h3>
            <DriveLinks />
          </>
        ) : null}
        {section === "general" ? (
          <>
        <label className="mt-4 block text-sm text-mute">
          Immich server URL
          <input
            defaultValue={settings.immichUrl}
            key={settings.immichUrl}
            onBlur={(event) => patch({ immichUrl: event.target.value.trim() })}
            className="mt-1 h-10 w-full rounded-control border border-line bg-canvas px-3 text-ink"
          />
        </label>
        <label className="mt-3 block text-sm text-mute">
          Immich API key
          <input
            type="password"
            defaultValue={settings.apiKey}
            key={settings.apiKey ? "set" : "empty"}
            onBlur={(event) => patch({ apiKey: event.target.value.trim() })}
            className="mt-1 h-10 w-full rounded-control border border-line bg-canvas px-3 text-ink"
          />
        </label>
        <div className="mt-4">
          <div className="mb-2 flex justify-between text-sm text-mute">
            <span>DBSCAN threshold</span>
            <span>{settings.threshold.toFixed(2)}</span>
          </div>
          <Slider.Root
            min={0.3}
            max={0.5}
            step={0.01}
            value={[settings.threshold]}
            onValueChange={([value]) => patch({ threshold: value })}
            className="relative flex h-5 items-center"
          >
            <Slider.Track className="relative h-1 flex-1 rounded-full bg-line">
              <Slider.Range className="absolute h-full rounded-full bg-accent" />
            </Slider.Track>
            <Slider.Thumb className="block h-4 w-4 rounded-full bg-accent" />
          </Slider.Root>
        </div>
        <div className="mt-4">
          <p className="mb-2 text-sm text-mute">Upload speed</p>
          <Tabs
            value={settings.uploadSpeed}
            tabs={[
              { id: "fast", label: "Fast" },
              { id: "steady", label: "Steady (0.1s pause)" },
              { id: "safe", label: "Safe (0.5s pause)" },
            ]}
            onChange={(value) => patch({ uploadSpeed: value as UploadSpeed })}
          />
        </div>
        <div className="mt-4">
          <p className="mb-2 text-sm text-mute">Theme</p>
          <Tabs
            value={settings.theme}
            tabs={[
              { id: "dark", label: "Dark" },
              { id: "light", label: "Light" },
              { id: "system", label: "System" },
            ]}
            onChange={(value) => patch({ theme: value as ThemeMode })}
          />
        </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
