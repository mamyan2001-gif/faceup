"use client";

import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { cn } from "@/lib/utils";

export function Avatar({ className, src, alt }: { className?: string; src: string; alt: string }) {
  return (
    <AvatarPrimitive.Root className={cn("inline-flex overflow-hidden rounded-full bg-canvas", className)}>
      <AvatarPrimitive.Image src={src} alt={alt} className="h-full w-full object-cover" />
      <AvatarPrimitive.Fallback className="flex h-full w-full items-center justify-center text-sm text-mute">
        {alt.slice(0, 1) || "?"}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
