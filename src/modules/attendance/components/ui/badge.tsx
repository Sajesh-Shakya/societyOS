import * as React from "react";
import { cn } from "@/modules/attendance/lib/utils";

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

const VARIANT: Record<BadgeVariant, string> = {
  default: "border-accent bg-accent text-white",
  secondary: "border-line bg-wash text-ink",
  destructive: "border-stop-line bg-stop-soft text-stop",
  outline: "border-line bg-card text-mute",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "pill text-xs font-medium",
        VARIANT[variant],
        className,
      )}
      {...props}
    />
  );
}
