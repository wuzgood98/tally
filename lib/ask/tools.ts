/**
 * Every tool Ask Tally may use for this person. Cashiers get none; the report
 * tools are only offered to people who can see reports, and the draft tools
 * only while drafting is on and to people who may make that change
 * somewhere, so the model never learns they exist for anyone else.
 */

import type { ToolDeps } from "@/lib/ask/tool-kit";
import { documentTools } from "@/lib/ask/tools-documents";
import { draftTools } from "@/lib/ask/tools-drafts";
import type { DraftBudget, DraftTools } from "@/lib/ask/tools-drafts";
import { reportTools } from "@/lib/ask/tools-reports";
import { salesTools } from "@/lib/ask/tools-sales";
import { stockTools } from "@/lib/ask/tools-stock";
import { canAskTally, canViewReports } from "@/lib/permissions";

type BaseTools = ReturnType<typeof stockTools> &
  ReturnType<typeof documentTools> &
  ReturnType<typeof salesTools>;

export type AskTools = BaseTools &
  Partial<ReturnType<typeof reportTools>> &
  DraftTools;

/**
 * `draftBudget` is how many drafts this answer may make, or null when Ask
 * Tally may not draft changes: then the draft tools aren't offered at all.
 */
export const askTools = (
  deps: ToolDeps,
  draftBudget: DraftBudget | null = null
): AskTools | null => {
  const { viewer } = deps.context;

  if (!canAskTally(viewer)) {
    return null;
  }

  const base: BaseTools = {
    ...stockTools(deps),
    ...documentTools(deps),
    ...salesTools(deps),
  };

  const tools: AskTools = { ...base };

  if (canViewReports(viewer)) {
    Object.assign(tools, reportTools(deps));
  }

  if (draftBudget !== null) {
    Object.assign(tools, draftTools(deps, draftBudget));
  }

  return tools;
};
