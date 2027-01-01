import * as React from "react";
import { cn } from "@/modules/attendance/lib/utils";

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("field min-h-24", className)} {...props} />;
}
