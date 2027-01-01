"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  cardInputSchema,
  columnTitleSchema,
  moveCardSchema,
  type BoardCard,
  type BoardColumn,
  type CardInput,
} from "@/domain/board";
import { requireSession, type Session } from "@/server/db/session";
import {
  createCard,
  createColumn,
  deleteCard,
  deleteColumn,
  moveCard,
  renameColumn,
  reorderColumns,
  updateCard,
} from "@/server/store/board";
import { canEdit, getSociety, type Society } from "@/server/store/workspace";

type ActionResult<T = void> = T extends void
  ? { ok: true } | { ok: false; error: string }
  : { ok: true; data: T } | { ok: false; error: string };

const uuid = z.string().uuid();

async function editor(societyId: string): Promise<{ session: Session; society: Society }> {
  const path = `/app/s/${societyId}/board`;
  const session = await requireSession(path);
  const society = await getSociety(session, societyId);
  if (!society) redirect("/app");
  if (!canEdit(society.role)) throw new Error("Viewers cannot edit the board.");
  return { session, society };
}

export async function createColumnAction(societyId: string, title: string): Promise<ActionResult<BoardColumn>> {
  const parsed = columnTitleSchema.safeParse(title);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a column title." };
  try {
    const { session, society } = await editor(societyId);
    const col = await createColumn(session, society.id, parsed.data);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true, data: col };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not create column." };
  }
}

export async function renameColumnAction(societyId: string, columnId: string, title: string): Promise<ActionResult> {
  if (!uuid.safeParse(columnId).success) return { ok: false, error: "Invalid column." };
  const parsed = columnTitleSchema.safeParse(title);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a column title." };
  try {
    const { session, society } = await editor(societyId);
    await renameColumn(session, society.id, columnId, parsed.data);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not rename column." };
  }
}

export async function reorderColumnsAction(societyId: string, orderedIds: string[]): Promise<ActionResult> {
  const parsed = z.array(uuid).min(1).max(30).safeParse(orderedIds);
  if (!parsed.success) return { ok: false, error: "Invalid column order." };
  try {
    const { session, society } = await editor(societyId);
    await reorderColumns(session, society.id, parsed.data);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not reorder columns." };
  }
}

export async function deleteColumnAction(societyId: string, columnId: string): Promise<ActionResult> {
  if (!uuid.safeParse(columnId).success) return { ok: false, error: "Invalid column." };
  try {
    const { session, society } = await editor(societyId);
    await deleteColumn(session, society.id, columnId);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not delete column." };
  }
}

export async function createCardAction(societyId: string, input: CardInput): Promise<ActionResult<BoardCard>> {
  const parsed = cardInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check card details." };
  try {
    const { session, society } = await editor(societyId);
    const card = await createCard(session, society.id, parsed.data);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true, data: card };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not create card." };
  }
}

export async function updateCardAction(societyId: string, cardId: string, input: CardInput): Promise<ActionResult<BoardCard>> {
  if (!uuid.safeParse(cardId).success) return { ok: false, error: "Invalid card." };
  const parsed = cardInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check card details." };
  try {
    const { session, society } = await editor(societyId);
    const card = await updateCard(session, society.id, cardId, parsed.data);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true, data: card };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save card." };
  }
}

export async function moveCardAction(
  societyId: string,
  cardId: string,
  targetColumnId: string,
  targetPosition: number,
): Promise<ActionResult> {
  const parsed = moveCardSchema.safeParse({ cardId, targetColumnId, targetPosition });
  if (!parsed.success) return { ok: false, error: "Invalid move." };
  try {
    const { session, society } = await editor(societyId);
    await moveCard(session, society.id, parsed.data.cardId, parsed.data.targetColumnId, parsed.data.targetPosition);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not move card." };
  }
}

export async function deleteCardAction(societyId: string, cardId: string): Promise<ActionResult> {
  if (!uuid.safeParse(cardId).success) return { ok: false, error: "Invalid card." };
  try {
    const { session, society } = await editor(societyId);
    await deleteCard(session, society.id, cardId);
    revalidatePath(`/app/s/${society.id}/board`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not delete card." };
  }
}
