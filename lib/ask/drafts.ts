/**
 * Ask Tally's drafts: changes it proposes and a person confirms. A draft
 * tool returns them, the palette shows each as a card, and Confirm posts it
 * back to a server action that re-parses it and runs the same domain
 * function as the form, so a draft from the browser is worth no more than
 * the form itself. Client-safe: no server or database imports.
 */

import { z } from "zod";

import {
  canDraftPurchaseOrder,
  canRequestStock,
  canSetReorderPoint,
} from "@/lib/permissions";
import type { Actor } from "@/lib/permissions";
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

/**
 * A tool's output, read on the client: the drafts in it, each parsed, so a
 * card only ever shows what Confirm would accept. Output without drafts
 * fails to parse; a draft that doesn't parse is dropped.
 */
export const toolDraftsSchema = z.object({
  drafts: z.array(z.unknown()).transform((items) =>
    items.flatMap((item) => {
      const parsed = askDraftSchema.safeParse(item);

      return parsed.success ? [parsed.data] : [];
    })
  ),
});

/** A branch as the drafting checks need it. */
export interface DraftPlace {
  readonly id: string;
  readonly kind: string;
}

/**
 * Everything that differs by kind of draft, in one place: the tool that
 * makes it, its words, and who may make it where.
 */
interface DraftKindInfo {
  /** The draft tool that makes this kind. */
  readonly tool: string;
  /** "stock request", for the card's title. */
  readonly noun: string;
  /** "Requested", once Confirm made it. */
  readonly done: string;
  /** What the prompt says may be drafted. */
  readonly promptWords: string;
  /** The status line while the tool runs. */
  readonly running: string;
  /** Only stores may make it, or any branch. */
  readonly at: "store" | "any";
  /** The form's own check, for this person at this branch. */
  readonly may: (actor: Actor, branchId: string) => boolean;
}

export const DRAFT_KINDS = {
  purchase_order: {
    at: "any",
    done: "Drafted",
    may: canDraftPurchaseOrder,
    noun: "purchase order",
    promptWords: "purchase orders",
    running: "Drafting purchase orders",
    tool: "draftPurchaseOrders",
  },
  reorder_point: {
    at: "any",
    done: "Changed",
    may: canSetReorderPoint,
    noun: "reorder point",
    promptWords: "a reorder point",
    running: "Drafting a reorder point",
    tool: "draftReorderPoint",
  },
  stock_request: {
    at: "store",
    done: "Requested",
    may: canRequestStock,
    noun: "stock request",
    promptWords: "a stock request to the warehouse",
    running: "Drafting a stock request",
    tool: "draftStockRequest",
  },
} as const satisfies Record<AskDraftKind, DraftKindInfo>;

/** The kinds in the order the prompt and the tool list name them. */
export const DRAFT_KIND_ORDER = [
  "stock_request",
  "purchase_order",
  "reorder_point",
] as const satisfies readonly AskDraftKind[];

export type DraftToolName = (typeof DRAFT_KINDS)[AskDraftKind]["tool"];

/** Whether this person may make this kind of draft at this branch. */
export const mayDraftAt = (
  kind: AskDraftKind,
  actor: Actor,
  place: DraftPlace
): boolean => {
  const info: DraftKindInfo = DRAFT_KINDS[kind];

  return (
    (info.at === "any" || place.kind === "store") && info.may(actor, place.id)
  );
};

/**
 * The kinds this person may draft at some branch: the draft tools offered,
 * and whether an empty Ask suggests one. Storekeepers and cashiers get none.
 */
export const draftableKinds = (
  actor: Actor,
  branches: readonly DraftPlace[]
): readonly AskDraftKind[] =>
  DRAFT_KIND_ORDER.filter((kind) =>
    branches.some((place) => mayDraftAt(kind, actor, place))
  );

/**
 * A value for every draft tool, picked by its kind: for maps keyed by tool
 * name (status phrases, icons), so a new kind is added here only.
 */
export const byDraftTool = <T>(
  pick: (kind: AskDraftKind) => T
): Record<DraftToolName, T> => ({
  [DRAFT_KINDS.purchase_order.tool]: pick("purchase_order"),
  [DRAFT_KINDS.reorder_point.tool]: pick("reorder_point"),
  [DRAFT_KINDS.stock_request.tool]: pick("stock_request"),
});
