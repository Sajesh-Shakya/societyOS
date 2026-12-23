"use client";

import { btnPrimary } from "./shared";

export function PrintButton() {
  return <button type="button" className={btnPrimary} onClick={() => window.print()}>Print / save as PDF</button>;
}
