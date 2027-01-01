import "server-only";
import {
  DEFAULT_BOARD_COLUMNS,
  type BoardCard,
  type BoardColumn,
  type CardInput,
  type CardPriority,
} from "@/domain/board";
import type { Session } from "../db/session";
import { canEdit, type MemberRole } from "./workspace";

const fail = (what: string, code?: string): never => {
  throw new Error(`${what} (${code ?? "no row"})`);
};

function toColumn(row: Record<string, unknown>): BoardColumn {
  return {
    id: row.id as string,
    societyId: row.society_id as string,
    title: row.title as string,
    position: Number(row.position ?? 0),
  };
}

function toCard(row: Record<string, unknown>): BoardCard {
  return {
    id: row.id as string,
    societyId: row.society_id as string,
    columnId: row.column_id as string,
    title: row.title as string,
    description: (row.description as string) ?? "",
    position: Number(row.position ?? 0),
    priority: ((row.priority as CardPriority) ?? "medium"),
    labels: Array.isArray(row.labels) ? (row.labels as string[]) : [],
    assigneeId: (row.assignee_id as string | null) ?? null,
    dueDate: (row.due_date as string | null) ?? null,
    eventId: (row.event_id as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

const COLUMN_SELECT = "id, society_id, title, position";
const CARD_SELECT = "id, society_id, column_id, title, description, position, priority, labels, assignee_id, due_date, event_id, created_at, updated_at";

export async function getBoard(
  session: Session,
  societyId: string,
  role: MemberRole,
): Promise<{ columns: BoardColumn[]; cards: BoardCard[] }> {
  const { db } = session;
  let { data: colRows, error: colError } = await db
    .from("board_columns")
    .select(COLUMN_SELECT)
    .eq("society_id", societyId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (colError) fail("Could not load board columns", colError.code);

  // Seed default Trello-like columns the first time an editor visits an empty board.
  if ((colRows ?? []).length === 0 && canEdit(role)) {
    const seed = DEFAULT_BOARD_COLUMNS.map((title, position) => ({
      society_id: societyId,
      title,
      position,
    }));
    const { data: inserted, error: seedError } = await db
      .from("board_columns")
      .insert(seed)
      .select(COLUMN_SELECT);
    if (!seedError && inserted) {
      colRows = inserted.sort((a, b) => Number(a.position) - Number(b.position));
    }
  }

  const { data: cardRows, error: cardError } = await db
    .from("board_cards")
    .select(CARD_SELECT)
    .eq("society_id", societyId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (cardError) fail("Could not load board cards", cardError.code);

  return {
    columns: (colRows ?? []).map((r) => toColumn(r as Record<string, unknown>)),
    cards: (cardRows ?? []).map((r) => toCard(r as Record<string, unknown>)),
  };
}

export async function createColumn({ db }: Session, societyId: string, title: string): Promise<BoardColumn> {
  const { data: existing } = await db
    .from("board_columns")
    .select("position")
    .eq("society_id", societyId)
    .order("position", { ascending: false })
    .limit(1);
  const nextPos = existing && existing.length > 0 ? Number(existing[0].position) + 1 : 0;
  const { data, error } = await db
    .from("board_columns")
    .insert({ society_id: societyId, title, position: nextPos })
    .select(COLUMN_SELECT)
    .single();
  if (error || !data) fail("Could not create column", error?.code);
  return toColumn(data as Record<string, unknown>);
}

export async function renameColumn({ db }: Session, societyId: string, columnId: string, title: string): Promise<void> {
  const { error } = await db
    .from("board_columns")
    .update({ title })
    .eq("id", columnId)
    .eq("society_id", societyId);
  if (error) fail("Could not rename column", error.code);
}

export async function reorderColumns({ db }: Session, societyId: string, orderedIds: string[]): Promise<void> {
  await Promise.all(
    orderedIds.map((id, position) =>
      db.from("board_columns").update({ position }).eq("id", id).eq("society_id", societyId),
    ),
  );
}

export async function deleteColumn({ db }: Session, societyId: string, columnId: string): Promise<void> {
  const { error } = await db.from("board_columns").delete().eq("id", columnId).eq("society_id", societyId);
  if (error) fail("Could not delete column", error.code);
}

export async function createCard({ db, user }: Session, societyId: string, input: CardInput): Promise<BoardCard> {
  const { data: existing } = await db
    .from("board_cards")
    .select("position")
    .eq("society_id", societyId)
    .eq("column_id", input.columnId)
    .order("position", { ascending: false })
    .limit(1);
  const nextPos = existing && existing.length > 0 ? Number(existing[0].position) + 1 : 0;
  const { data, error } = await db
    .from("board_cards")
    .insert({
      society_id: societyId,
      column_id: input.columnId,
      title: input.title,
      description: input.description,
      position: nextPos,
      priority: input.priority,
      labels: input.labels,
      assignee_id: input.assigneeId,
      due_date: input.dueDate,
      event_id: input.eventId,
      created_by: user.id,
    })
    .select(CARD_SELECT)
    .single();
  if (error || !data) fail("Could not create card", error?.code);
  return toCard(data as Record<string, unknown>);
}

export async function updateCard({ db }: Session, societyId: string, cardId: string, input: CardInput): Promise<BoardCard> {
  const { data, error } = await db
    .from("board_cards")
    .update({
      column_id: input.columnId,
      title: input.title,
      description: input.description,
      priority: input.priority,
      labels: input.labels,
      assignee_id: input.assigneeId,
      due_date: input.dueDate,
      event_id: input.eventId,
    })
    .eq("id", cardId)
    .eq("society_id", societyId)
    .select(CARD_SELECT)
    .single();
  if (error || !data) fail("Could not update card", error?.code);
  return toCard(data as Record<string, unknown>);
}

export async function moveCard(
  { db }: Session,
  societyId: string,
  cardId: string,
  targetColumnId: string,
  targetPosition: number,
): Promise<void> {
  const { data: allCards, error } = await db
    .from("board_cards")
    .select("id, column_id, position, created_at")
    .eq("society_id", societyId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) fail("Could not load cards for move", error.code);

  const rows = (allCards ?? []) as Array<{ id: string; column_id: string; position: number; created_at: string }>;
  const moving = rows.find((r) => r.id === cardId);
  if (!moving) throw new Error("Card not found");

  const sourceColumnId = moving.column_id;
  const affected = new Set([sourceColumnId, targetColumnId]);
  const byCol = new Map<string, string[]>();
  for (const col of affected) byCol.set(col, []);
  for (const r of rows) {
    if (r.id === cardId) continue;
    if (affected.has(r.column_id)) byCol.get(r.column_id)!.push(r.id);
  }
  const dest = byCol.get(targetColumnId)!;
  const clamped = Math.max(0, Math.min(targetPosition, dest.length));
  dest.splice(clamped, 0, cardId);

  const updates: Array<PromiseLike<unknown>> = [];
  for (const [colId, ids] of byCol.entries()) {
    ids.forEach((id, position) => {
      updates.push(
        db
          .from("board_cards")
          .update({ column_id: colId, position })
          .eq("id", id)
          .eq("society_id", societyId),
      );
    });
  }
  await Promise.all(updates);
}

export async function deleteCard({ db }: Session, societyId: string, cardId: string): Promise<void> {
  const { error } = await db.from("board_cards").delete().eq("id", cardId).eq("society_id", societyId);
  if (error) fail("Could not delete card", error.code);
}
