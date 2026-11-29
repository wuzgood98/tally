"use server";

import { revalidatePath } from "next/cache";

import { confirmDraft } from "@/lib/ask/confirm";
import type { AskDraftOutcome, AskDraftRawInput } from "@/lib/ask/drafts";
import { askTallyDraftsOn } from "@/lib/ask/switch";
import { getDb } from "@/lib/db";
import { getViewer } from "@/lib/session";

/**
 * Confirm on an Ask Tally card. No model call, so it counts against no
 * limit; the draft is checked again from scratch (`confirmDraft`).
 */
export const confirmAskDraft = async (
  draft: AskDraftRawInput
): Promise<AskDraftOutcome> => {
  const [viewer, draftsOn] = await Promise.all([
    getViewer(),
    askTallyDraftsOn(),
  ]);

  if (viewer === null) {
    return { error: "Your session ended. Sign in again.", ok: false };
  }

  const outcome = await confirmDraft(getDb(), viewer, draft, { draftsOn });

  if (outcome.ok) {
    // Badges and counts in the layout catch up, as after the forms.
    revalidatePath("/", "layout");
  }

  return outcome;
};
