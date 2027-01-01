import * as React from "react";
import { cn } from "@/modules/attendance/lib/utils";

export type ButtonVariant = "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";
export type ButtonSize = "default" | "xs" | "sm" | "lg" | "icon";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default: "btn-primary",
  outline: "btn-secondary",
  secondary: "btn-secondary bg-wash hover:bg-card",
  ghost: "btn bg-transparent text-ink hover:bg-wash",
  destructive: "btn border-stop-line bg-stop-soft text-stop hover:bg-stop hover:text-white",
  link: "btn-quiet",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: "",
  xs: "min-h-7 px-2 py-0.5 text-xs",
  sm: "min-h-9 px-3 py-1 text-sm",
  lg: "min-h-11 px-5 py-2.5 text-base",
  icon: "h-9 w-9 p-0",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  asChild?: boolean;
}

export function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(VARIANT_CLASSES[variant], SIZE_CLASSES[size], className);
  if (asChild && React.isValidElement(children)) {
    const child = children as React.ReactElement<{ className?: string }>;
    return React.cloneElement(child, {
      ...props,
      className: cn(classes, child.props.className),
    } as Record<string, unknown>);
  }
  return (
    <button className={classes} {...props}>
      {children}
    </button>
  );
}
