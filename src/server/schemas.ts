import { z } from "zod";
import { planContentSchema } from "@/domain/event";
import { INPUT_MODES, MAX_INPUT_CHARS } from "@/domain/extraction";
import { MAX_QUESTION_CHARS } from "@/domain/faq";
import { isKnownBody } from "@/domain/rules/registry";

export const extractRequestSchema = z
  .object({
    universityId: z.string().max(40),
    bodyId: z.string().max(40),
    mode: z.enum(INPUT_MODES),
    text: z.string().trim().min(10, "Tell us a little more about the event.").max(MAX_INPUT_CHARS),
  })
  .strict()
  .refine((v) => isKnownBody(v.universityId, v.bodyId), { message: "Unknown university or sub-body.", path: ["universityId"] });

const knownBody = (c: z.infer<typeof planContentSchema>) => isKnownBody(c.facts.universityId, c.facts.bodyId);

export const demoPlanRequestSchema = z
  .object({ content: planContentSchema.refine(knownBody, { message: "Unknown university or sub-body.", path: ["facts", "universityId"] }) })
  .strict();

export const faqRequestSchema = z
  .object({ planId: z.string().uuid(), question: z.string().trim().min(2).max(MAX_QUESTION_CHARS) })
  .strict();
