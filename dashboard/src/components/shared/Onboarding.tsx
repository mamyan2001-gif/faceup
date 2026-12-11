"use client";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useFaceFlow } from "@/lib/store";
import { CloudUpload, ScanFace, UserRound } from "lucide-react";
import { useState } from "react";

const SLIDES = [
  {
    icon: ScanFace,
    title: "Import the library",
    body: "FaceUP reads the photos Immich has already indexed and waits until faces are detected.",
  },
  {
    icon: UserRound,
    title: "Name each person",
    body: "Clusters become people. Type a name once and every photo of that face stays together.",
  },
  {
    icon: CloudUpload,
    title: "Upload to Drive",
    body: "Named people land in their own Drive folder. You can pause and resume without starting over.",
  },
];

export function Onboarding() {
  const open = !useFaceFlow((state) => state.onboarded);
  const dismiss = useFaceFlow((state) => state.dismissOnboarding);
  const [step, setStep] = useState(0);
  const slide = SLIDES[step];
  const Icon = slide.icon;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && dismiss()}>
      <DialogContent title="Welcome to FaceUP" className="max-w-md">
        <div className="grid place-items-center py-6 text-center">
          <div className="mb-5 grid h-16 w-16 place-items-center rounded-full bg-accent/15 text-accent">
            <Icon className="h-7 w-7" />
          </div>
          <p className="text-xs uppercase tracking-wide text-mute">
            Step {step + 1} of {SLIDES.length}
          </p>
          <h2 className="mt-2 text-2xl font-semibold">{slide.title}</h2>
          <p className="mt-3 max-w-sm text-sm text-mute">{slide.body}</p>
        </div>
        <div className="flex justify-between">
          <Button variant="ghost" onClick={dismiss}>
            Skip
          </Button>
          <Button
            onClick={() => {
              if (step === SLIDES.length - 1) dismiss();
              else setStep(step + 1);
            }}
          >
            {step === SLIDES.length - 1 ? "Get started" : "Next"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
