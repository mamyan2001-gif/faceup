"use client";

import { QuickActions } from "@/components/dashboard/QuickActions";
import { UploadProgress } from "@/components/upload/UploadProgress";
import { Tabs } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { useFaceFlow } from "@/lib/store";
import type { TabId } from "@/types";
import { ScanFace, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { SettingsForm } from "@/components/settings/SettingsForm";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "photos", label: "Photos" },
  { id: "people", label: "People" },
];

export function TopBar() {
  const tab = useFaceFlow((state) => state.tab);
  const setTab = useFaceFlow((state) => state.setTab);
  const banner = useFaceFlow((state) => state.banner);
  const hydrate = useFaceFlow((state) => state.hydrate);
  const toast = useFaceFlow((state) => state.toast);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const drive = params.get("drive");
    if (!drive) return;
    if (drive === "connected") toast("Google Drive connected");
    else if (drive === "error") toast(params.get("message") || "Google Drive connection failed");
    window.history.replaceState(null, "", window.location.pathname);
  }, [toast]);

  return (
    <header className="sticky top-0 z-30">
      {banner ? (
        <div className="flex items-center justify-between gap-4 bg-danger/15 px-6 py-2 text-sm text-danger">
          <span>Immich is unreachable. {banner}</span>
          <button className="font-medium underline" onClick={() => void hydrate(true)}>
            Retry
          </button>
        </div>
      ) : null}
      <div className="site-bar flex flex-wrap items-center gap-3 border-b border-line bg-canvas px-6 py-3 text-ink">
        <button
          type="button"
          className="flex items-center gap-2 text-2xl font-semibold tracking-tight"
          onClick={() => {
            setSettingsOpen(false);
            setTab("dashboard");
          }}
        >
          <span className="grid h-8 w-8 place-items-center rounded-control bg-[#2f8fd4] text-white">
            <ScanFace className="h-4 w-4" />
          </span>
          FaceUP
        </button>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <QuickActions />
          <Tooltip label="Settings">
            <button
              aria-label="Settings"
              className="site-icon grid h-10 w-10 shrink-0 place-items-center rounded-control border border-line text-mute hover:text-ink"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="h-4 w-4" />
            </button>
          </Tooltip>
        </div>
      </div>
      <div className="site-menu overflow-x-auto border-b border-line bg-canvas px-6 py-3">
        <Tabs
          className="site-tabs"
          value={tab}
          tabs={TABS}
          onChange={(value) => setTab(value as TabId)}
        />
      </div>
      <UploadProgress />
      <SettingsForm open={settingsOpen} onOpenChange={setSettingsOpen} />
    </header>
  );
}
