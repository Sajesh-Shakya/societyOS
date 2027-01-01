import * as React from "react";
import { cn } from "@/modules/attendance/lib/utils";

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded bg-wash", className)} {...props} />;
}
