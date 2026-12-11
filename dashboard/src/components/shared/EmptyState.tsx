import { Button } from "@/components/ui/button";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="grid place-items-center rounded-card border border-dashed border-line px-6 py-16 text-center">
      <Icon className="mb-4 h-8 w-8 text-mute" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 max-w-sm text-sm text-mute">{body}</p>
      <Button className="mt-6" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}
