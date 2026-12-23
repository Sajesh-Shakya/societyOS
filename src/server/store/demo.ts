import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { academicYearOf, formatAcademicYear } from "@/domain/academic-year";
import { planContentSchema, type PlanContent } from "@/domain/event";
import { adminClient } from "../db/admin";
import { todayIso } from "../env";

export interface DemoPlan {
  id: string;
  content: PlanContent;
  createdAt: string;
}

const g = globalThis as unknown as { __demoMemory?: Map<string, DemoPlan> };
const memory = () => (g.__demoMemory ??= new Map<string, DemoPlan>());
const MEMORY_CAP = 500;

/**
 * Public sandbox plans: `events` rows with is_demo = true and no society. Written with the service
 * role after validation and rate limiting, because anonymous users have no INSERT grant.
 */
export async function saveDemoPlan(content: PlanContent): Promise<DemoPlan> {
  const valid = planContentSchema.parse(content);
  const { facts } = valid;
  const db = adminClient();
  if (!db) {
    const plan = { id: randomUUID(), content: valid, createdAt: new Date().toISOString() };
    const store = memory();
    if (store.size >= MEMORY_CAP) store.delete(store.keys().next().value as string);
    store.set(plan.id, plan);
    return plan;
  }
  const { data, error } = await db
    .from("events")
    .insert({
      is_demo: true,
      university_id: facts.universityId,
      body_id: facts.bodyId,
      title: facts.title,
      event_date: facts.eventDate,
      academic_year: formatAcademicYear(academicYearOf(facts.eventDate ?? todayIso())),
      content: valid,
    })
    .select("id, created_at")
    .single();
  if (error || !data) throw new Error(`Could not save demo plan (${error?.code ?? "no row"})`);
  return { id: data.id as string, content: valid, createdAt: data.created_at as string };
}

export async function loadDemoPlan(id: string): Promise<DemoPlan | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const db = adminClient();
  if (!db) return memory().get(id) ?? null;
  const { data, error } = await db
    .from("events")
    .select("id, content, created_at")
    .eq("id", id)
    .eq("is_demo", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load demo plan (${error.code})`);
  if (!data) return null;
  const content = planContentSchema.safeParse(data.content);
  return content.success ? { id: data.id as string, content: content.data, createdAt: data.created_at as string } : null;
}
