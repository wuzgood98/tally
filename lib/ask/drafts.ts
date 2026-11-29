/**
 * Ask Tally's drafts: changes it proposes and a person confirms. A draft
 * tool returns them, the palette shows each as a card, and Confirm posts it
 * back to a server action that re-parses it and runs the same domain
 * function as the form, so a draft from the browser is worth no more than
 * the form itself. Client-safe: no server or database imports.
 */

import { z } from "zod";

import { queryString } from "@/lib/search-params";

/** Cards one answer may carry; beyond that, the form. */
export const ASK_MAX_DRAFTS = 3;

/** The most units one draft line may carry, as on the forms. */
export const ASK_MAX_DRAFT_QUANTITY = 100_000;

/** The most lines one draft may carry, as on the forms. */
export const ASK_MAX_DRAFT_LINES = 200;

/** The highest reorder point, as on the product page. */
export const ASK_MAX_REORDER_POINT = 100_000;

const id = z.int().positive();
const branchId = z.string().min(1).max(20);
const label = z.string().max(200);

const draftLine = z.object({
  name: label,
  productId: id,
  quantity: z.int().positive().max(ASK_MAX_DRAFT_QUANTITY),
  sku: label,
});

const draftLines = z.array(draftLine).min(1).max(ASK_MAX_DRAFT_LINES);

const stockRequestDraft = z.object({
  branchId,
  branchName: label,
  kind: z.literal("stock_request"),
  lines: draftLines,
  warehouseName: label,
});

const purchaseOrderDraft = z.object({
  branchId,
  branchName: label,
  kind: z.literal("purchase_order"),
  lines: draftLines,
  supplierId: id,
  supplierName: label,
});

const reorderPointDraft = z.object({
  branchId,
  branchName: label,
  /** The reorder point now: the branch's own, else the product's. */
  from: z.int().nonnegative(),
  kind: z.literal("reorder_point"),
  productId: id,
  productName: label,
  sku: label,
  to: z.int().nonnegative().max(ASK_MAX_REORDER_POINT),
});

/**
 * What Confirm posts. The names are only for the card; the action uses the
 * ids and quantities, and the domain function checks them again.
 */
export const askDraftSchema = z.discriminatedUnion("kind", [
  stockRequestDraft,
  purchaseOrderDraft,
  reorderPointDraft,
]);

export type AskDraft = z.infer<typeof askDraftSchema>;

/** A draft as Confirm posts it: parsed again before it's used. */
export type AskDraftRawInput = z.input<typeof askDraftSchema>;

export type AskDraftLine = z.infer<typeof draftLine>;

export type AskDraftKind = AskDraft["kind"];

/** A product a draft tool left out, and why, for the answer to name. */
export interface AskSkipped {
  readonly name: string;
  readonly reason: string;
}

/** What every draft tool returns: the cards, and what it left out. */
export interface AskDraftsResult {
  readonly drafts: readonly AskDraft[];
  readonly skipped: readonly AskSkipped[];
  /** What to tell the person, so the model never says "done". */
  readonly say: string;
}

/** What Confirm gives back: the record it made, or why it couldn't. */
export type AskDraftOutcome =
  | { readonly ok: true; readonly label: string; readonly href: string }
  | { readonly ok: false; readonly error: string };

const linesParam = (lines: readonly AskDraftLine[]): string =>
  lines.map((line) => `${line.productId}:${line.quantity}`).join(",");

/** Confirm on a card: the server action, or a stand-in in tests. */
export type ConfirmDraft = (draft: AskDraft) => Promise<AskDraftOutcome>;

/** "Edit in form": the form the draft stands for, filled in from it. */
export const draftEditHref = (draft: AskDraft): string => {
  switch (draft.kind) {
    case "stock_request": {
      return `/requests/new${queryString({ branch: draft.branchId, lines: linesParam(draft.lines) })}`;
    }

    case "purchase_order": {
      return `/purchase-orders/new${queryString({ branch: draft.branchId, lines: linesParam(draft.lines), supplier: draft.supplierId })}`;
    }

    case "reorder_point": {
      return `/products/${draft.productId}`;
    }

    default: {
      const unknown: never = draft;

      throw new Error(`No form for ${JSON.stringify(unknown)}.`);
    }
  }
};

/** Whether a tool's output carries drafts, read on the client. */
export const isDraftsResult = (output: unknown): output is AskDraftsResult =>
  typeof output === "object" &&
  output !== null &&
  "drafts" in output &&
  Array.isArray(output.drafts);
