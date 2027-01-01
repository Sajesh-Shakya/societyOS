import { z } from "zod";

export const CARD_PRIORITIES = ["low", "medium", "high"] as const;
export type CardPriority = (typeof CARD_PRIORITIES)[number];

export const DEFAULT_BOARD_COLUMNS = [
  "To do",
  "In progress",
  "Waiting on union",
  "Done",
] as const;

export const SUGGESTED_LABELS = [
  "Event",
  "Finance",
  "Union",
  "Social",
  "Comms",
  "Urgent",
] as const;

export interface BoardColumn {
  id: string;
  societyId: string;
  title: string;
  position: number;
}

export interface BoardCard {
  id: string;
  societyId: string;
  columnId: string;
  title: string;
  description: string;
  position: number;
  priority: CardPriority;
  labels: string[];
  assigneeId: string | null;
  dueDate: string | null;
  eventId: string | null;
  createdAt: string;
  updatedAt: string;
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();

export const columnTitleSchema = z.string().trim().min(1, "Give the column a title.").max(60, "Keep column titles under 60 characters.");

export const labelSchema = z.string().trim().min(1).max(24);

export const cardInputSchema = z.object({
  columnId: uuid,
  title: z.string().trim().min(1, "Give the card a title.").max(140, "Keep card titles under 140 characters."),
  description: z.string().trim().max(4000).default(""),
  priority: z.enum(CARD_PRIORITIES).default("medium"),
  labels: z.array(labelSchema).max(8).default([]),
  assigneeId: uuid.nullable().default(null),
  dueDate: isoDate.nullable().default(null),
  eventId: uuid.nullable().default(null),
});

export type CardInput = z.infer<typeof cardInputSchema>;

export const moveCardSchema = z.object({
  cardId: uuid,
  targetColumnId: uuid,
  targetPosition: z.number().int().min(0).max(10_000),
});

export function parseLabelsInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim().slice(0, 24);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 8) break;
  }
  return result;
}

export interface BoardFilter {
  query: string;
  assigneeId: string; // "" = all, "unassigned" = null, or uuid
  priority: "" | CardPriority;
}

export function filterCards(cards: BoardCard[], filter: BoardFilter): BoardCard[] {
  const q = filter.query.trim().toLowerCase();
  return cards.filter((card) => {
    if (filter.priority && card.priority !== filter.priority) return false;
    if (filter.assigneeId === "unassigned" && card.assigneeId !== null) return false;
    if (filter.assigneeId && filter.assigneeId !== "unassigned" && card.assigneeId !== filter.assigneeId) return false;
    if (q) {
      const hay = `${card.title} ${card.description} ${card.labels.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Pure reorder of cards across or within columns. Returns the updated list of cards
 * with contiguous 0..n-1 positions in every affected column.
 */
export function moveCardInList(
  cards: BoardCard[],
  cardId: string,
  targetColumnId: string,
  targetPosition: number,
): BoardCard[] {
  const moving = cards.find((c) => c.id === cardId);
  if (!moving) return cards;

  const without = cards.filter((c) => c.id !== cardId);
  const byCol = new Map<string, BoardCard[]>();

  for (const c of without) {
    const list = byCol.get(c.columnId) ?? [];
    list.push(c);
    byCol.set(c.columnId, list);
  }
  for (const list of byCol.values()) {
    list.sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  }

  const dest = byCol.get(targetColumnId) ?? [];
  const clamped = Math.max(0, Math.min(targetPosition, dest.length));
  dest.splice(clamped, 0, { ...moving, columnId: targetColumnId });
  byCol.set(targetColumnId, dest);

  const out: BoardCard[] = [];
  for (const list of byCol.values()) {
    list.forEach((card, index) => {
      out.push(card.position === index ? card : { ...card, position: index });
    });
  }
  return out;
}

export function isCardOverdue(dueDate: string | null, todayIso: string): boolean {
  return Boolean(dueDate && dueDate < todayIso);
}
