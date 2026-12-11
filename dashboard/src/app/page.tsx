"use client";

import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { MainActions } from "@/components/dashboard/QuickActions";
import { StatsRow } from "@/components/dashboard/StatsRow";
import { PeopleGrid } from "@/components/people/PeopleGrid";
import { PhotoGrid } from "@/components/photos/PhotoGrid";
import { Onboarding } from "@/components/shared/Onboarding";
import { Toaster } from "@/components/shared/Toast";
import { TopBar } from "@/components/shared/TopBar";
import { Skeleton } from "@/components/ui/skeleton";
import { useFaceFlow } from "@/lib/store";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";

export default function HomePage() {
  const tab = useFaceFlow((state) => state.tab);
  const hydrate = useFaceFlow((state) => state.hydrate);
  const booted = useFaceFlow((state) => state.booted);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar />
      <main className="mx-auto max-w-6xl px-6 py-6">
        {booted ? <MainActions /> : null}
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="mt-4 space-y-4"
          >
            {!booted ? (
              <div className="grid gap-4 md:grid-cols-4">
                {[0, 1, 2, 3].map((item) => (
                  <Skeleton key={item} className="h-28" />
                ))}
              </div>
            ) : null}
            {booted && tab === "dashboard" ? (
              <>
                <StatsRow />
                <ActivityFeed />
              </>
            ) : null}
            {booted && tab === "photos" ? <PhotoGrid /> : null}
            {booted && tab === "people" ? <PeopleGrid /> : null}
          </motion.div>
        </AnimatePresence>
      </main>
      <Onboarding />
      <Toaster />
    </div>
  );
}
