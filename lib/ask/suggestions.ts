/**
 * The questions an empty Ask Tally offers. Fixed in code (no model call),
 * worded for this person and the branch they're looking at, and only ones
 * the tools can answer for them.
 */

import type { AskScope } from "@/lib/ask/context";
import { draftableKinds, mayDraftAt } from "@/lib/ask/drafts";
import {
  canAskTally,
  canViewBranchReport,
  canViewEveryBranchReport,
} from "@/lib/permissions";
import type { Actor } from "@/lib/permissions";

/** The branch on screen, or null for all branches. */
export interface SuggestionPlace {
  readonly id: string;
  readonly name: string;
  readonly kind: "store" | "warehouse";
}

const MAX_SUGGESTIONS = 4;

export const askSuggestions = (
  actor: Actor,
  here: SuggestionPlace | null
): string[] => {
  if (here === null) {
    return [
      "What's running low across the branches?",
      "Which transfers are still on the road?",
      "What sold best this week?",
      // A manager's reports cover their own branch only.
      canViewEveryBranchReport(actor)
        ? "Which branch lost the most to shrinkage this month?"
        : "Which purchase orders are still due?",
    ];
  }

  const atHere = `at ${here.name}`;

  const questions =
    here.kind === "warehouse"
      ? [
          `What's running low ${atHere}?`,
          "Which stock requests are waiting to be fulfilled?",
          `Which purchase orders are still due ${atHere}?`,
        ]
      : [
          `What's running low ${atHere}?`,
          `What's on the way to ${here.name}?`,
          `What sold best ${atHere} this week?`,
        ];

  const last = canViewBranchReport(actor, here.id)
    ? `How much stock did ${here.name} lose this month?`
    : "Which deliveries came in most recently?";

  return [...questions, last].slice(0, MAX_SUGGESTIONS);
};

/**
 * The one change an empty Ask offers to draft, when drafting is on: for the
 * branch on screen, and only one this person may make there. None for all
 * branches, since a draft is for one branch.
 */
export const draftSuggestion = (
  actor: Actor,
  here: SuggestionPlace | null
): string | null => {
  if (here === null) {
    return null;
  }

  if (mayDraftAt("stock_request", actor, here)) {
    return `Request what's low at ${here.name} from the warehouse`;
  }

  return mayDraftAt("purchase_order", actor, here)
    ? `Draft orders for what's low at ${here.name}`
    : null;
};

export interface AskPaletteSettings {
  readonly suggestions: readonly string[];
  /** Ask Tally may draft changes for this person to confirm. */
  readonly drafting: boolean;
}

/** Where the company's switches stand for this request. */
export interface AskSwitches {
  /** From `askTallyOn()`: the server's key and the company's opt-in. */
  readonly askOn: boolean;
  /** From `askTallyDraftsOn()`: whether Ask Tally may draft changes. */
  readonly draftsOn?: boolean;
}

/**
 * What the palette needs for Ask Tally: its suggestions and whether it may
 * draft, or null when Ask Tally is off or isn't for this person.
 */
export const askPaletteSettings = (
  actor: Actor,
  scope: AskScope,
  branches: readonly SuggestionPlace[],
  { askOn, draftsOn = false }: AskSwitches
): AskPaletteSettings | null => {
  if (!askOn || !canAskTally(actor)) {
    return null;
  }

  const here =
    scope.kind === "branch"
      ? branches.find((item) => item.id === scope.branchId)
      : undefined;

  const drafting = draftsOn && draftableKinds(actor, branches).length > 0;
  const questions = askSuggestions(actor, here ?? null);
  const draft = drafting ? draftSuggestion(actor, here ?? null) : null;

  return {
    drafting,
    // The draft takes the last place, so the list stays the same length.
    suggestions:
      draft === null
        ? questions
        : [...questions.slice(0, MAX_SUGGESTIONS - 1), draft],
  };
};
