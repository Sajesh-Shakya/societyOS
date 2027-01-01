"use client";

import { forwardRef, useImperativeHandle, useRef, useState, type ChangeEvent } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "@/modules/attendance/components/ui/button";

export interface FilePickerButtonHandle {
  reset: () => void;
}

export interface FilePickerButtonProps {
  accept: string;
  disabled?: boolean;
  isLoading?: boolean;
  label?: string;
  loadingLabel?: string;
  noFileLabel?: string;
  onFileSelected: (file: File) => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  id?: string;
  name?: string;
}

export const FilePickerButton = forwardRef<FilePickerButtonHandle, FilePickerButtonProps>(
  function FilePickerButton(
    {
      accept,
      disabled,
      isLoading,
      label = "Choose file",
      loadingLabel,
      noFileLabel = "No file chosen",
      onFileSelected,
      variant = "outline",
      size,
      className,
      id,
      name,
    },
    ref,
  ) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [fileName, setFileName] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
      reset() {
        setFileName(null);
        if (inputRef.current) inputRef.current.value = "";
      },
    }));

    function handleChange(e: ChangeEvent<HTMLInputElement>) {
      const file = e.target.files?.[0];
      if (!file) return;
      setFileName(file.name);
      onFileSelected(file);
    }

    return (
      <div className={className ?? "flex flex-wrap items-center gap-3"}>
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept={accept}
          onChange={handleChange}
          disabled={disabled || isLoading}
          className="sr-only"
        />
        <Button
          type="button"
          variant={variant}
          size={size}
          disabled={disabled || isLoading}
          onClick={() => inputRef.current?.click()}
        >
          {isLoading ? (loadingLabel ?? "Working…") : label}
        </Button>
        <span className="text-sm text-mute">{fileName ?? noFileLabel}</span>
      </div>
    );
  },
);
