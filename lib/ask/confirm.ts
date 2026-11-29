/**
 * Confirm on an Ask Tally draft. The draft comes back from the browser, so
 * it's parsed again and handed to the very function its form calls, which
 * checks the person's permissions itself: confirming a draft can do nothing
 * the form couldn't. The switch is checked first, so turning drafting off
 * stops cards already on screen too.
 */

import { and, eq } from "drizzle-orm";

import { askDraftSchema } from "@/lib/ask/drafts";
import type {
  AskDraft,
  AskDraftLine,
  AskDraftOutcome,
  AskDraftRawInput,
} from "@/lib/ask/drafts";
import { setStockSettings } from "@/lib/catalogue";
import type { Db } from "@/lib/db/client";
import { stockLevel } from "@/lib/db/schema";
import { formatCount } from "@/lib/format";
import { canAskTally } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions";
import { StockError } from "@/lib/stock/errors";
import { draftPurchaseOrder } from "@/lib/stock/purchase-orders";
import { requestStock } from "@/lib/stock/requests";

const OFF =
  "Ask Tally can't make changes any more: head office turned drafting off. Use Edit in form.";

const lineInput = (lines: readonly AskDraftLine[]) =>
  lines.map((line) => ({
    productId: line.productId,
    quantity: line.quantity,
  }));

/** The shelf location stays as it is: the draft only moves the reorder point. */
const binLocationOf = async (
  db: Db,
  branchId: string,
  productId: number
): Promise<string | null> => {
  const [row] = await db
    .select({ binLocation: stockLevel.binLocation })
    .from(stockLevel)
    .where(
      and(
        eq(stockLevel.branchId, branchId),
        eq(stockLevel.productId, productId)
      )
    );

  return row?.binLocation ?? null;
};

const carryOut = async (
  db: Db,
  actor: Actor,
  draft: AskDraft
): Promise<AskDraftOutcome> => {
  switch (draft.kind) {
    case "stock_request": {
      const result = await requestStock(
        db,
        actor,
        { branchId: draft.branchId, lines: lineInput(draft.lines) },
        { source: "ask" }
      );

      return { href: `/requests/${result.id}`, label: result.number, ok: true };
    }

    case "purchase_order": {
      const result = await draftPurchaseOrder(
        db,
        actor,
        {
          branchId: draft.branchId,
          lines: lineInput(draft.lines),
          supplierId: draft.supplierId,
        },
        { source: "ask" }
      );

      return {
        href: `/purchase-orders/${result.id}`,
        label: result.number,
        ok: true,
      };
    }

    case "reorder_point": {
      await setStockSettings(db, actor, {
        binLocation: await binLocationOf(db, draft.branchId, draft.productId),
        branchId: draft.branchId,
        productId: draft.productId,
        reorderPoint: draft.to,
      });

      return {
        href: `/products/${draft.productId}`,
        label: `${draft.productName} at ${draft.branchName}: ${formatCount(draft.to)}`,
        ok: true,
      };
    }

    default: {
      const unknown: never = draft;

      throw new Error(`No way to confirm ${JSON.stringify(unknown)}.`);
    }
  }
};

export const confirmDraft = async (
  db: Db,
  actor: Actor,
  raw: AskDraftRawInput,
  { draftsOn }: { readonly draftsOn: boolean }
): Promise<AskDraftOutcome> => {
  if (!draftsOn) {
    return { error: OFF, ok: false };
  }

  if (!canAskTally(actor)) {
    return { error: "Ask Tally isn't for your role.", ok: false };
  }

  const parsed = askDraftSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      error: "That draft can't be read. Use Edit in form.",
      ok: false,
    };
  }

  try {
    return await carryOut(db, actor, parsed.data);
  } catch (error) {
    if (!(error instanceof StockError)) {
      throw error;
    }

    return { error: error.message, ok: false };
  }
};
