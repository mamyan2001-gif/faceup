"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useFaceFlow } from "@/lib/store";

export function Toaster() {
  const toasts = useFaceFlow((state) => state.toasts);
  const dismissToast = useFaceFlow((state) => state.dismissToast);
  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-50 flex w-80 flex-col gap-2">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 text-sm shadow-card"
          >
            <span>{toast.message}</span>
            {toast.undo ? (
              <button
                className="font-medium text-accent"
                onClick={() => {
                  toast.undo?.();
                  dismissToast(toast.id);
                }}
              >
                Undo
              </button>
            ) : null}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
