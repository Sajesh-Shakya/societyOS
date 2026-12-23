import { addDays } from "../calendar/working-days";
import type { Preset } from "./types";

const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export const formatLongDate = (iso: string): string => LONG_DATE.format(new Date(`${iso}T00:00:00Z`));

/** Moves a date forward to the next Saturday so preset events land on a plausible day. */
function nextSaturday(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, (6 - day + 7) % 7);
}

export const presetDate = (preset: Preset, today: string): string => nextSaturday(addDays(today, preset.daysAhead));

export const renderPreset = (preset: Preset, today: string): string =>
  preset.text.replace("{date}", formatLongDate(presetDate(preset, today)));
