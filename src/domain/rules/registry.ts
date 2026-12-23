import { exeterRulebook } from "./rulebooks/exeter";
import { imperialRulebook } from "./rulebooks/imperial";
import type { Rulebook, SubBody } from "./types";

/** Adding a university is one rulebook module plus one line here. */
export const RULEBOOKS: readonly Rulebook[] = [imperialRulebook, exeterRulebook];

export const getRulebook = (universityId: string): Rulebook | undefined =>
  RULEBOOKS.find((r) => r.id === universityId);

export const getBody = (universityId: string, bodyId: string): SubBody | undefined =>
  getRulebook(universityId)?.bodies.find((b) => b.id === bodyId);

export const isKnownBody = (universityId: string, bodyId: string): boolean =>
  getBody(universityId, bodyId) !== undefined;
