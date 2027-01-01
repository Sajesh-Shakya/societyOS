"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  GripVertical,
  Plus,
  Search,
  Tag,
  Trash2,
  User,
} from "lucide-react";
import {
  createCardAction,
  createColumnAction,
  deleteCardAction,
  deleteColumnAction,
  moveCardAction,
  renameColumnAction,
  reorderColumnsAction,
  updateCardAction,
} from "@/app/app/board-actions";
import { Drawer } from "@/components/ui/Drawer";
import {
  CARD_PRIORITIES,
  SUGGESTED_LABELS,
  filterCards,
  isCardOverdue,
  moveCardInList,
  parseLabelsInput,
  type BoardCard,
  type BoardColumn,
  type CardPriority,
} from "@/domain/board";
import { formatLongDate } from "@/domain/rules/presets";

export interface BoardMemberOption {
  userId: string;
  email: string;
  role: "owner" | "committee" | "viewer";
}

export interface BoardEventOption {
  id: string;
  title: string;
  eventDate: string | null;
}

const PRIORITY_META: Record<CardPriority, { label: string; className: string }> = {
  low: { label: "Low", className: "border-line bg-wash text-mute" },
  medium: { label: "Medium", className: "border-warn-line bg-warn-soft text-warn" },
  high: { label: "High", className: "border-stop-line bg-stop-soft text-stop" },
};

export function SocietyBoard({
  societyId,
  initialColumns,
  initialCards,
  members,
  events,
  canEdit,
  todayIso,
}: {
  societyId: string;
  initialColumns: BoardColumn[];
  initialCards: BoardCard[];
  members: BoardMemberOption[];
  events: BoardEventOption[];
  canEdit: boolean;
  todayIso: string;
}) {
  const [columns, setColumns] = useState<BoardColumn[]>(initialColumns);
  const [cards, setCards] = useState<BoardCard[]>(initialCards);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Filter state
  const [query, setQuery] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<"" | CardPriority>("");

  // Quick add card state per column
  const [addingInCol, setAddingInCol] = useState<string | null>(null);
  const [newCardTitle, setNewCardTitle] = useState("");

  // Add column state
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColumnTitle, setNewColumnTitle] = useState("");

  // Rename column state
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");

  // Drag-and-drop state
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [dropTargetColId, setDropTargetColId] = useState<string | null>(null);

  // Selected card for Drawer
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? null,
    [cards, selectedCardId],
  );

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.userId, m])),
    [members],
  );
  const eventById = useMemo(
    () => new Map(events.map((e) => [e.id, e])),
    [events],
  );

  const visibleCards = useMemo(
    () => filterCards(cards, { query, assigneeId: assigneeFilter, priority: priorityFilter }),
    [cards, query, assigneeFilter, priorityFilter],
  );

  const hasFilter = Boolean(query.trim() || assigneeFilter || priorityFilter);

  function cardsForColumn(columnId: string): BoardCard[] {
    return visibleCards
      .filter((c) => c.columnId === columnId)
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  }

  function handleAddColumn(e: React.FormEvent) {
    e.preventDefault();
    const title = newColumnTitle.trim();
    if (!title) return;
    setError(null);
    startTransition(async () => {
      const res = await createColumnAction(societyId, title);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setColumns((prev) => [...prev, res.data]);
      setNewColumnTitle("");
      setAddingColumn(false);
    });
  }

  function handleRenameColumn(columnId: string) {
    const title = renameTitle.trim();
    if (!title) {
      setRenamingColId(null);
      return;
    }
    setError(null);
    setColumns((prev) => prev.map((c) => (c.id === columnId ? { ...c, title } : c)));
    setRenamingColId(null);
    startTransition(async () => {
      const res = await renameColumnAction(societyId, columnId, title);
      if (!res.ok) setError(res.error);
    });
  }

  function handleMoveColumn(columnId: string, delta: -1 | 1) {
    const idx = columns.findIndex((c) => c.id === columnId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= columns.length) return;
    const next = [...columns];
    const [moved] = next.splice(idx, 1);
    next.splice(nextIdx, 0, moved);
    const renumbered = next.map((c, position) => ({ ...c, position }));
    setColumns(renumbered);
    setError(null);
    startTransition(async () => {
      const res = await reorderColumnsAction(societyId, renumbered.map((c) => c.id));
      if (!res.ok) setError(res.error);
    });
  }

  function handleDeleteColumn(columnId: string) {
    const colCards = cards.filter((c) => c.columnId === columnId);
    const col = columns.find((c) => c.id === columnId);
    if (!col) return;
    const msg =
      colCards.length > 0
        ? `Delete "${col.title}" and its ${colCards.length} card${colCards.length === 1 ? "" : "s"}?`
        : `Delete column "${col.title}"?`;
    if (!window.confirm(msg)) return;
    setError(null);
    setColumns((prev) => prev.filter((c) => c.id !== columnId));
    setCards((prev) => prev.filter((c) => c.columnId !== columnId));
    if (selectedCard?.columnId === columnId) setSelectedCardId(null);
    startTransition(async () => {
      const res = await deleteColumnAction(societyId, columnId);
      if (!res.ok) setError(res.error);
    });
  }

  function handleAddCard(columnId: string, e: React.FormEvent) {
    e.preventDefault();
    const title = newCardTitle.trim();
    if (!title) return;
    setError(null);
    startTransition(async () => {
      const res = await createCardAction(societyId, {
        columnId,
        title,
        description: "",
        priority: "medium",
        labels: [],
        assigneeId: null,
        dueDate: null,
        eventId: null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCards((prev) => [...prev, res.data]);
      setNewCardTitle("");
      setAddingInCol(null);
    });
  }

  function performCardMove(cardId: string, targetColumnId: string, targetPosition: number) {
    const previous = cards;
    setCards((prev) => moveCardInList(prev, cardId, targetColumnId, targetPosition));
    setError(null);
    startTransition(async () => {
      const res = await moveCardAction(societyId, cardId, targetColumnId, targetPosition);
      if (!res.ok) {
        setCards(previous);
        setError(res.error);
      }
    });
  }

  function handleDropOnColumn(targetColumnId: string) {
    if (!draggingCardId || !canEdit) return;
    const destCount = cards.filter((c) => c.columnId === targetColumnId && c.id !== draggingCardId).length;
    performCardMove(draggingCardId, targetColumnId, destCount);
    setDraggingCardId(null);
    setDropTargetColId(null);
  }

  function handleDropOnCard(targetCard: BoardCard) {
    if (!draggingCardId || draggingCardId === targetCard.id || !canEdit) return;
    performCardMove(draggingCardId, targetCard.columnId, targetCard.position);
    setDraggingCardId(null);
    setDropTargetColId(null);
  }

  return (
    <div className="mt-6 space-y-5">
      {error ? (
        <p role="alert" className="state-stop text-sm font-medium">
          {error}
        </p>
      ) : null}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1 sm:max-w-xs">
          <Search
            aria-hidden
            size={16}
            strokeWidth={1.75}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter cards by title or label"
            aria-label="Filter cards"
            className="field-sm pl-9"
          />
        </div>
        <select
          aria-label="Filter by assignee"
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          className="field-sm w-auto min-w-[11rem]"
        >
          <option value="">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.email}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as "" | CardPriority)}
          className="field-sm w-auto min-w-[9rem]"
        >
          <option value="">All priorities</option>
          {CARD_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_META[p].label} priority
            </option>
          ))}
        </select>
        {hasFilter ? (
          <button
            type="button"
            className="btn-quiet"
            onClick={() => {
              setQuery("");
              setAssigneeFilter("");
              setPriorityFilter("");
            }}
          >
            Clear filters
          </button>
        ) : null}
        {canEdit ? (
          <div className="ml-auto">
            {addingColumn ? (
              <form onSubmit={handleAddColumn} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newColumnTitle}
                  onChange={(e) => setNewColumnTitle(e.target.value)}
                  placeholder="Column title"
                  aria-label="New column title"
                  maxLength={60}
                  autoFocus
                  className="field-sm w-44"
                />
                <button type="submit" className="btn-primary min-h-9 px-3 py-1 text-sm" disabled={isPending}>
                  Add
                </button>
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => {
                    setAddingColumn(false);
                    setNewColumnTitle("");
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button type="button" className="btn-secondary min-h-9 px-3 py-1 text-sm" onClick={() => setAddingColumn(true)}>
                <Plus aria-hidden size={16} strokeWidth={1.75} />
                Add column
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Kanban columns: stacked cleanly on narrow phones, horizontal grid/scroll on wider screens */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {columns.map((col, colIndex) => {
          const colCards = cardsForColumn(col.id);
          const isDropTarget = dropTargetColId === col.id;
          return (
            <section
              key={col.id}
              aria-label={col.title}
              onDragOver={(e) => {
                if (!canEdit || !draggingCardId) return;
                e.preventDefault();
                setDropTargetColId(col.id);
              }}
              onDragLeave={() => {
                if (dropTargetColId === col.id) setDropTargetColId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnColumn(col.id);
              }}
              className={`flex min-h-[14rem] flex-col rounded-sheet border bg-wash/70 p-3 transition-colors ${
                isDropTarget ? "border-accent bg-accent-soft/60" : "border-line"
              }`}
            >
              <header className="mb-3 flex items-center justify-between gap-2">
                {renamingColId === col.id ? (
                  <form
                    className="flex flex-1 items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRenameColumn(col.id);
                    }}
                  >
                    <input
                      type="text"
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      aria-label="Rename column"
                      maxLength={60}
                      autoFocus
                      onBlur={() => handleRenameColumn(col.id)}
                      className="field-sm flex-1"
                    />
                  </form>
                ) : (
                  <div className="flex min-w-0 items-center gap-2">
                    <h2
                      className="truncate text-sm font-semibold text-ink"
                      onDoubleClick={() => {
                        if (!canEdit) return;
                        setRenamingColId(col.id);
                        setRenameTitle(col.title);
                      }}
                    >
                      {col.title}
                    </h2>
                    <span className="num rounded-full border border-line bg-card px-2 py-0.5 text-xs text-mute">
                      {colCards.length}
                    </span>
                  </div>
                )}

                {canEdit && renamingColId !== col.id ? (
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-faint hover:bg-card hover:text-ink disabled:opacity-30"
                      aria-label={`Move ${col.title} left`}
                      disabled={colIndex === 0}
                      onClick={() => handleMoveColumn(col.id, -1)}
                    >
                      <ArrowLeft aria-hidden size={14} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-faint hover:bg-card hover:text-ink disabled:opacity-30"
                      aria-label={`Move ${col.title} right`}
                      disabled={colIndex === columns.length - 1}
                      onClick={() => handleMoveColumn(col.id, 1)}
                    >
                      <ArrowRight aria-hidden size={14} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-faint hover:bg-card hover:text-stop"
                      aria-label={`Delete ${col.title}`}
                      onClick={() => handleDeleteColumn(col.id)}
                    >
                      <Trash2 aria-hidden size={14} strokeWidth={1.75} />
                    </button>
                  </div>
                ) : null}
              </header>

              <div className="flex flex-1 flex-col gap-2.5">
                {colCards.map((card) => {
                  const assignee = card.assigneeId ? memberById.get(card.assigneeId) : null;
                  const linkedEvent = card.eventId ? eventById.get(card.eventId) : null;
                  const overdue = isCardOverdue(card.dueDate, todayIso);
                  const priority = PRIORITY_META[card.priority];

                  return (
                    <article
                      key={card.id}
                      draggable={canEdit}
                      onDragStart={(e) => {
                        setDraggingCardId(card.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggingCardId(null);
                        setDropTargetColId(null);
                      }}
                      onDragOver={(e) => {
                        if (!canEdit || !draggingCardId || draggingCardId === card.id) return;
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDropOnCard(card);
                      }}
                      className={`group rounded border border-line bg-card p-3 transition-colors hover:border-faint ${
                        draggingCardId === card.id ? "opacity-50" : ""
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {canEdit ? (
                          <GripVertical
                            aria-hidden
                            size={15}
                            strokeWidth={1.75}
                            className="mt-0.5 shrink-0 cursor-grab text-faint"
                          />
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setSelectedCardId(card.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="break-words text-[15px] font-medium leading-snug text-ink group-hover:text-accent">
                            {card.title}
                          </p>
                          {card.description ? (
                            <p className="mt-1 line-clamp-2 text-xs text-mute">{card.description}</p>
                          ) : null}
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className={`pill text-[11px] ${priority.className}`}>{priority.label}</span>
                        {card.labels.map((label) => (
                          <span
                            key={label}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2 py-0.5 text-[11px] font-medium text-mute"
                          >
                            <Tag aria-hidden size={10} strokeWidth={1.75} />
                            {label}
                          </span>
                        ))}
                      </div>

                      {(card.dueDate || assignee || linkedEvent) ? (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 text-xs text-mute">
                          {card.dueDate ? (
                            <span className={`num inline-flex items-center gap-1 ${overdue ? "font-semibold text-stop" : ""}`}>
                              <Calendar aria-hidden size={12} strokeWidth={1.75} />
                              {formatLongDate(card.dueDate)}
                            </span>
                          ) : null}
                          {assignee ? (
                            <span className="inline-flex min-w-0 items-center gap-1 truncate">
                              <User aria-hidden size={12} strokeWidth={1.75} className="shrink-0" />
                              <span className="truncate">{assignee.email.split("@")[0]}</span>
                            </span>
                          ) : null}
                          {linkedEvent ? (
                            <span className="truncate text-accent">{linkedEvent.title}</span>
                          ) : null}
                        </div>
                      ) : null}

                      {canEdit && columns.length > 1 ? (
                        <div className="mt-2 flex items-center justify-end gap-1">
                          {colIndex > 0 ? (
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 text-xs text-faint hover:bg-wash hover:text-ink"
                              aria-label={`Move "${card.title}" to ${columns[colIndex - 1].title}`}
                              onClick={() =>
                                performCardMove(
                                  card.id,
                                  columns[colIndex - 1].id,
                                  cards.filter((c) => c.columnId === columns[colIndex - 1].id).length,
                                )
                              }
                            >
                              ← {columns[colIndex - 1].title}
                            </button>
                          ) : null}
                          {colIndex < columns.length - 1 ? (
                            <button
                              type="button"
                              className="rounded px-1.5 py-0.5 text-xs text-faint hover:bg-wash hover:text-ink"
                              aria-label={`Move "${card.title}" to ${columns[colIndex + 1].title}`}
                              onClick={() =>
                                performCardMove(
                                  card.id,
                                  columns[colIndex + 1].id,
                                  cards.filter((c) => c.columnId === columns[colIndex + 1].id).length,
                                )
                              }
                            >
                              {columns[colIndex + 1].title} →
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {canEdit ? (
                <div className="mt-3">
                  {addingInCol === col.id ? (
                    <form onSubmit={(e) => handleAddCard(col.id, e)} className="space-y-2">
                      <input
                        type="text"
                        value={newCardTitle}
                        onChange={(e) => setNewCardTitle(e.target.value)}
                        placeholder="Card title"
                        aria-label={`New card in ${col.title}`}
                        maxLength={140}
                        autoFocus
                        className="field-sm bg-card"
                      />
                      <div className="flex items-center gap-2">
                        <button type="submit" className="btn-primary min-h-9 px-3 py-1 text-sm" disabled={isPending}>
                          Add card
                        </button>
                        <button
                          type="button"
                          className="btn-quiet"
                          onClick={() => {
                            setAddingInCol(null);
                            setNewCardTitle("");
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-sm font-medium text-mute hover:bg-card hover:text-ink"
                      onClick={() => {
                        setAddingInCol(col.id);
                        setNewCardTitle("");
                      }}
                    >
                      <Plus aria-hidden size={15} strokeWidth={1.75} />
                      Add card
                    </button>
                  )}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      {/* Card Detail Drawer */}
      <CardDetailDrawer
        card={selectedCard}
        societyId={societyId}
        columns={columns}
        members={members}
        events={events}
        canEdit={canEdit}
        onClose={() => setSelectedCardId(null)}
        onUpdated={(updated) => {
          setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        }}
        onDeleted={(cardId) => {
          setCards((prev) => prev.filter((c) => c.id !== cardId));
          setSelectedCardId(null);
        }}
      />
    </div>
  );
}

function CardDetailDrawer({
  card,
  societyId,
  columns,
  members,
  events,
  canEdit,
  onClose,
  onUpdated,
  onDeleted,
}: {
  card: BoardCard | null;
  societyId: string;
  columns: BoardColumn[];
  members: BoardMemberOption[];
  events: BoardEventOption[];
  canEdit: boolean;
  onClose: () => void;
  onUpdated: (card: BoardCard) => void;
  onDeleted: (cardId: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [columnId, setColumnId] = useState("");
  const [priority, setPriority] = useState<CardPriority>("medium");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [labelsRaw, setLabelsRaw] = useState("");
  const [eventId, setEventId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [loadedId, setLoadedId] = useState<string | null>(null);

  if (card && card.id !== loadedId) {
    setLoadedId(card.id);
    setTitle(card.title);
    setDescription(card.description);
    setColumnId(card.columnId);
    setPriority(card.priority);
    setAssigneeId(card.assigneeId ?? "");
    setDueDate(card.dueDate ?? "");
    setLabelsRaw(card.labels.join(", "));
    setEventId(card.eventId ?? "");
    setFormError(null);
  }
  if (!card && loadedId !== null) {
    setLoadedId(null);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!card || !canEdit) return;
    setFormError(null);
    startSaving(async () => {
      const res = await updateCardAction(societyId, card.id, {
        columnId,
        title,
        description,
        priority,
        labels: parseLabelsInput(labelsRaw),
        assigneeId: assigneeId || null,
        dueDate: dueDate || null,
        eventId: eventId || null,
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      onUpdated(res.data);
      onClose();
    });
  }

  function handleDelete() {
    if (!card || !canEdit) return;
    if (!window.confirm(`Delete "${card.title}"?`)) return;
    startSaving(async () => {
      const res = await deleteCardAction(societyId, card.id);
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      onDeleted(card.id);
    });
  }

  const toggleSuggestedLabel = (label: string) => {
    const current = parseLabelsInput(labelsRaw);
    const exists = current.some((l) => l.toLowerCase() === label.toLowerCase());
    const next = exists
      ? current.filter((l) => l.toLowerCase() !== label.toLowerCase())
      : [...current, label].slice(0, 8);
    setLabelsRaw(next.join(", "));
  };

  const linkedEvent = card?.eventId ? events.find((e) => e.id === card.eventId) : null;

  return (
    <Drawer
      open={Boolean(card)}
      onClose={onClose}
      title={card?.title ?? "Card"}
      meta={columns.find((c) => c.id === card?.columnId)?.title}
      scrollKey={card?.id}
      footer={
        canEdit && card ? (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="btn-quiet text-stop decoration-stop/40 hover:decoration-stop"
              disabled={saving}
              onClick={handleDelete}
            >
              Delete card
            </button>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary min-h-9 px-3 py-1 text-sm" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" form="board-card-form" className="btn-primary min-h-9 px-4 py-1 text-sm" disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        ) : null
      }
    >
      {card ? (
        <form id="board-card-form" onSubmit={handleSave} className="space-y-4">
          {formError ? <p role="alert" className="state-stop text-sm">{formError}</p> : null}
          <div>
            <label htmlFor="card-title" className="label">Title</label>
            <input
              id="card-title"
              type="text"
              className="field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={!canEdit}
              required
              maxLength={140}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="card-col" className="label">Column</label>
              <select
                id="card-col"
                className="field"
                value={columnId}
                onChange={(e) => setColumnId(e.target.value)}
                disabled={!canEdit}
              >
                {columns.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="card-priority" className="label">Priority</label>
              <select
                id="card-priority"
                className="field"
                value={priority}
                onChange={(e) => setPriority(e.target.value as CardPriority)}
                disabled={!canEdit}
              >
                {CARD_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_META[p].label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="card-assignee" className="label">Assignee</label>
              <select
                id="card-assignee"
                className="field"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                disabled={!canEdit}
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.email} ({m.role === "owner" ? "Admin" : m.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="card-due" className="label">Due date</label>
              <input
                id="card-due"
                type="date"
                className="field num"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={!canEdit}
              />
            </div>
          </div>

          <div>
            <label htmlFor="card-labels" className="label">Labels</label>
            <input
              id="card-labels"
              type="text"
              className="field"
              value={labelsRaw}
              onChange={(e) => setLabelsRaw(e.target.value)}
              disabled={!canEdit}
              placeholder="Event, Finance, Union"
            />
            {canEdit ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SUGGESTED_LABELS.map((label) => {
                  const active = parseLabelsInput(labelsRaw).some((l) => l.toLowerCase() === label.toLowerCase());
                  return (
                    <button
                      key={label}
                      type="button"
                      className={active ? "chip-on min-h-7 px-2.5 text-xs" : "chip min-h-7 px-2.5 text-xs"}
                      onClick={() => toggleSuggestedLabel(label)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {events.length > 0 ? (
            <div>
              <label htmlFor="card-event" className="label">Linked event (optional)</label>
              <select
                id="card-event"
                className="field"
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
                disabled={!canEdit}
              >
                <option value="">None</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}{ev.eventDate ? ` (${ev.eventDate})` : ""}
                  </option>
                ))}
              </select>
              {linkedEvent ? (
                <p className="mt-1.5 text-sm">
                  <Link href={`/app/s/${societyId}/events/${linkedEvent.id}`} className="link">
                    Open linked event plan
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <label htmlFor="card-desc" className="label">Notes</label>
            <textarea
              id="card-desc"
              rows={5}
              className="field"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!canEdit}
              maxLength={4000}
              placeholder="Checklist notes, links, or handover context…"
            />
          </div>
        </form>
      ) : null}
    </Drawer>
  );
}
