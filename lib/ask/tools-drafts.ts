/**
 * Ask Tally's draft tools: a stock request, purchase orders and a reorder
 * point, each returned as a draft for a person to confirm. They only read
 * (the data port has nothing that writes); Confirm is a server action the
 * model can't reach. Quantities come from the reorder suggestion unless the
 * person said a number, so the model never makes one up.
 */

import { z } from "zod";

import { isRefusal, resolveCoverage } from "@/lib/ask/context";
import type { AskBranch, AskContext, AskRefusal } from "@/lib/ask/context";
import type { ProductInfo } from "@/lib/ask/data";
import {
  ASK_MAX_DRAFT_LINES,
  ASK_MAX_DRAFT_QUANTITY,
  ASK_MAX_DRAFTS,
  ASK_MAX_REORDER_POINT,
} from "@/lib/ask/drafts";
import type {
  AskDraft,
  AskDraftLine,
  AskDraftsResult,
  AskSkipped,
} from "@/lib/ask/drafts";
import { branchArgument, defineTool } from "@/lib/ask/tool-kit";
import type { ToolDeps } from "@/lib/ask/tool-kit";
import {
  canDraftPurchaseOrder,
  canRequestStock,
  canSetReorderPoint,
} from "@/lib/permissions";
import type { ReorderLine } from "@/lib/queries/overview";
import { topUpQuantity } from "@/lib/stock/top-up";

/** How many drafts this answer may still make; shared by every draft tool. */
export interface DraftBudget {
  left: number;
}

export const newDraftBudget = (): DraftBudget => ({ left: ASK_MAX_DRAFTS });

const productsArgument = z
  .array(
    z.object({
      productId: z.int().positive(),
      quantity: z
        .int()
        .positive()
        .max(ASK_MAX_DRAFT_QUANTITY)
        .optional()
        .describe(
          "Only when the person said how many. Leave out to use the reorder suggestion."
        ),
    })
  )
  .min(1)
  .max(ASK_MAX_DRAFT_LINES)
  .optional()
  .describe(
    'Only products the person named, with ids from findProducts or lowStock. For "what\'s low", leave this out: everything low at the branch is drafted.'
  );

type ProductsArgument = z.output<typeof productsArgument>;

const CONFIRM_WORDS =
  "Say you've drafted it and they can press Confirm to send it, or Edit in form. Never say it's done, sent or requested.";

const FULL_WORDS = `One answer can hold ${ASK_MAX_DRAFTS} drafts. Tell them to ask again, or use the form, for the rest.`;

/** One branch the question is about, or why there isn't one. */
const singleBranch = (
  context: AskContext,
  branch: string | undefined,
  what: string
): AskBranch | AskRefusal => {
  const coverage = resolveCoverage(context, branch);

  if (isRefusal(coverage)) {
    return coverage;
  }

  if (coverage.scope.kind === "all") {
    return { error: `Ask which branch the ${what} is for.` };
  }

  const { branchId } = coverage.scope;
  const found = context.branches.find((item) => item.id === branchId);

  return found ?? { error: "There's no such branch." };
};

/** A line wanted, before it's grouped into a draft. */
interface Wanted {
  readonly line: AskDraftLine;
  readonly supplierId: number | null;
  readonly supplierName: string | null;
}

interface Gathered {
  readonly wanted: readonly Wanted[];
  readonly skipped: readonly AskSkipped[];
}

/** The suggestion, kept within what a form line may carry. */
const suggested = (line: ReorderLine): number =>
  Math.min(topUpQuantity(line), ASK_MAX_DRAFT_QUANTITY);

const fromReorderLine = (line: ReorderLine, quantity: number): Wanted => ({
  line: {
    name: line.name,
    productId: line.productId,
    quantity,
    sku: line.sku,
  },
  supplierId: line.supplierId,
  supplierName: line.supplierName,
});

const fromProduct = (info: ProductInfo, quantity: number): Wanted => ({
  line: { name: info.name, productId: info.id, quantity, sku: info.sku },
  supplierId: info.defaultSupplierId,
  supplierName: info.supplierName,
});

const NOTHING_NEEDED =
  "already has enough on the way, on order or requested to reach its top-up";

/** Everything low at the branch, at its suggested quantity. */
const gatherLow = (reorder: readonly ReorderLine[]): Gathered => {
  const wanted: Wanted[] = [];
  const skipped: AskSkipped[] = [];

  for (const line of reorder.slice(0, ASK_MAX_DRAFT_LINES)) {
    const quantity = suggested(line);

    if (quantity > 0) {
      wanted.push(fromReorderLine(line, quantity));
    } else {
      skipped.push({ name: line.name, reason: NOTHING_NEEDED });
    }
  }

  return { skipped, wanted };
};

/** The products named, at the quantity said or else the suggested one. */
const gatherNamed = async (
  { data }: ToolDeps,
  products: NonNullable<ProductsArgument>,
  reorder: readonly ReorderLine[],
  branchName: string
): Promise<Gathered> => {
  const wanted: Wanted[] = [];
  const skipped: AskSkipped[] = [];
  const seen = new Set<number>();
  const lowById = new Map(reorder.map((line) => [line.productId, line]));

  const infos = await Promise.all(
    products.map(async (item) => await data.product(item.productId))
  );

  for (const [index, item] of products.entries()) {
    const info = infos[index] ?? null;

    if (info === null) {
      skipped.push({
        name: `Product ${item.productId}`,
        reason: "doesn't exist",
      });
    } else if (seen.has(info.id)) {
      // Named twice: the first one stands.
    } else if (info.active) {
      seen.add(info.id);

      const low = lowById.get(info.id);

      const quantity =
        item.quantity ?? (low === undefined ? 0 : suggested(low));

      if (quantity > 0) {
        wanted.push(fromProduct(info, quantity));
      } else {
        skipped.push({
          name: info.name,
          reason:
            low === undefined
              ? `isn't low at ${branchName}, so there's no suggested quantity: ask how many`
              : NOTHING_NEEDED,
        });
      }
    } else {
      skipped.push({ name: info.name, reason: "is discontinued" });
    }
  }

  return { skipped, wanted };
};

const gather = async (
  deps: ToolDeps,
  branch: AskBranch,
  products: ProductsArgument
): Promise<Gathered> => {
  const reorder = await deps.data.reorderLines({
    branchId: branch.id,
    kind: "branch",
  });

  return products === undefined
    ? gatherLow(reorder)
    : await gatherNamed(deps, products, reorder, branch.name);
};

/** The result once the drafts are made, spending the budget. */
/** "a stock request for Spintex with 32 lines", so the model never counts. */
const draftWords = (draft: AskDraft): string => {
  if (draft.kind === "reorder_point") {
    return `${draft.productName}'s reorder point at ${draft.branchName}, from ${draft.from} to ${draft.to}`;
  }

  const lines = `${draft.lines.length} ${draft.lines.length === 1 ? "line" : "lines"}`;

  return draft.kind === "stock_request"
    ? `a stock request for ${draft.branchName} with ${lines}`
    : `a purchase order for ${draft.branchName} from ${draft.supplierName} with ${lines}`;
};

const drafted = (
  budget: DraftBudget,
  drafts: readonly AskDraft[],
  skipped: readonly AskSkipped[],
  full: boolean
): AskDraftsResult => {
  budget.left -= drafts.length;

  const products = `${skipped.length} ${skipped.length === 1 ? "product" : "products"}`;

  if (drafts.length === 0) {
    return {
      drafts,
      say: `Nothing was drafted; ${products} left out. Say why, quoting that count.`,
      skipped,
    };
  }

  const leftOut =
    skipped.length > 0 ? ` Say ${products} were left out, and why.` : "";

  const what = `Drafted ${drafts.map(draftWords).join("; ")}: quote these counts, never count lines yourself.`;

  return {
    drafts,
    say: `${what} ${CONFIRM_WORDS}${leftOut}${full ? ` ${FULL_WORDS}` : ""}`,
    skipped,
  };
};

const noBudget = (): AskRefusal => ({
  error: `This answer already holds ${ASK_MAX_DRAFTS} drafts. ${FULL_WORDS}`,
});

const draftStockRequest = (deps: ToolDeps, budget: DraftBudget) =>
  defineTool({
    description:
      'Draft a stock request from a store to the warehouse, for the person to confirm. Only when they ask for a change, such as "request what\'s low here" or "ask the warehouse for 40 rice".',
    inputSchema: z.object({
      branch: branchArgument,
      products: productsArgument,
    }),
    run: async ({
      branch,
      products,
    }): Promise<AskDraftsResult | AskRefusal> => {
      const { context } = deps;

      if (budget.left <= 0) {
        return noBudget();
      }

      const store = singleBranch(context, branch, "request");

      if (isRefusal(store)) {
        return store;
      }

      const warehouse = context.branches.find(
        (item) => item.kind === "warehouse"
      );

      if (store.kind !== "store" || warehouse === undefined) {
        return {
          error: `Requests go from a store to the warehouse, and ${store.name} isn't a store.`,
        };
      }

      if (!canRequestStock(context.viewer, store.id)) {
        return {
          error: `Only ${store.name}'s manager, or head office, can request stock for it.`,
        };
      }

      const { skipped, wanted } = await gather(deps, store, products);

      const drafts: AskDraft[] =
        wanted.length === 0
          ? []
          : [
              {
                branchId: store.id,
                branchName: store.name,
                kind: "stock_request",
                lines: wanted.map((item) => item.line),
                warehouseName: warehouse.name,
              },
            ];

      return drafted(budget, drafts, skipped, false);
    },
  });

/** Lines grouped by their usual supplier; those without one are left out. */
const bySupplier = (wanted: readonly Wanted[]) => {
  const groups = new Map<
    number,
    { readonly name: string; readonly lines: AskDraftLine[] }
  >();

  const skipped: AskSkipped[] = [];

  for (const item of wanted) {
    if (item.supplierId === null) {
      skipped.push({ name: item.line.name, reason: "has no usual supplier" });
    } else {
      const group = groups.get(item.supplierId) ?? {
        lines: [],
        name: item.supplierName ?? "Supplier",
      };

      group.lines.push(item.line);
      groups.set(item.supplierId, group);
    }
  }

  return { groups: [...groups], skipped };
};

const draftPurchaseOrders = (deps: ToolDeps, budget: DraftBudget) =>
  defineTool({
    description:
      'Draft purchase orders for a branch, one per usual supplier, for the person to confirm; head office still approves them. Only when they ask for a change, such as "order what\'s low here".',
    inputSchema: z.object({
      branch: branchArgument,
      products: productsArgument,
    }),
    run: async ({
      branch,
      products,
    }): Promise<AskDraftsResult | AskRefusal> => {
      const { context } = deps;

      if (budget.left <= 0) {
        return noBudget();
      }

      const place = singleBranch(context, branch, "order");

      if (isRefusal(place)) {
        return place;
      }

      if (!canDraftPurchaseOrder(context.viewer, place.id)) {
        return {
          error: `Only ${place.name}'s manager, or head office, can order for it.`,
        };
      }

      const gathered = await gather(deps, place, products);
      const { groups, skipped } = bySupplier(gathered.wanted);
      const fits = groups.slice(0, budget.left);
      const over = groups.slice(budget.left);

      const drafts: AskDraft[] = fits.map(([supplierId, group]) => ({
        branchId: place.id,
        branchName: place.name,
        kind: "purchase_order",
        lines: group.lines,
        supplierId,
        supplierName: group.name,
      }));

      const overflow: AskSkipped[] = over.flatMap(([, group]) =>
        group.lines.map((line) => ({
          name: line.name,
          reason: `is from ${group.name}, beyond this answer's ${ASK_MAX_DRAFTS} drafts`,
        }))
      );

      return drafted(
        budget,
        drafts,
        [...gathered.skipped, ...skipped, ...overflow],
        over.length > 0
      );
    },
  });

const draftReorderPoint = (deps: ToolDeps, budget: DraftBudget) =>
  defineTool({
    description:
      "Draft a new reorder point for one product at one branch, for the person to confirm. Only when they ask to change it and say the number.",
    inputSchema: z.object({
      branch: branchArgument,
      productId: z.int().positive(),
      reorderPoint: z
        .int()
        .nonnegative()
        .max(ASK_MAX_REORDER_POINT)
        .describe("The number the person said."),
    }),
    run: async ({
      branch,
      productId,
      reorderPoint,
    }): Promise<AskDraftsResult | AskRefusal> => {
      const { context, data } = deps;

      if (budget.left <= 0) {
        return noBudget();
      }

      const place = singleBranch(context, branch, "reorder point");

      if (isRefusal(place)) {
        return place;
      }

      if (!canSetReorderPoint(context.viewer, place.id)) {
        return {
          error: `Only ${place.name}'s manager, or head office, can change its reorder points.`,
        };
      }

      const [info, levels] = await Promise.all([
        data.product(productId),
        data.productLevels(productId),
      ]);

      if (info === null) {
        return { error: "There's no such product." };
      }

      const level = levels.find((item) => item.branchId === place.id);
      const from = level?.reorderOverride ?? info.reorderPoint;

      if (from === reorderPoint) {
        return {
          error: `${info.name}'s reorder point at ${place.name} is already ${reorderPoint}.`,
        };
      }

      return drafted(
        budget,
        [
          {
            branchId: place.id,
            branchName: place.name,
            from,
            kind: "reorder_point",
            productId: info.id,
            productName: info.name,
            sku: info.sku,
            to: reorderPoint,
          },
        ],
        [],
        false
      );
    },
  });

interface DraftToolSet {
  draftStockRequest: ReturnType<typeof draftStockRequest>;
  draftPurchaseOrders: ReturnType<typeof draftPurchaseOrders>;
  draftReorderPoint: ReturnType<typeof draftReorderPoint>;
}

export type DraftTools = Partial<DraftToolSet>;

export type DraftToolName = keyof DraftToolSet;

/** Every draft tool's name, for the prompt to say what may be drafted. */
export const DRAFT_TOOL_NAMES = [
  "draftStockRequest",
  "draftPurchaseOrders",
  "draftReorderPoint",
] as const satisfies readonly DraftToolName[];

/**
 * The draft tools this person may use at some branch; the caller offers
 * none when drafting is off. One budget per answer, shared by all three.
 */
export const draftTools = (deps: ToolDeps, budget: DraftBudget): DraftTools => {
  const { branches, viewer } = deps.context;
  const tools: DraftTools = {};

  const stores = branches.filter((item) => item.kind === "store");

  if (stores.some((item) => canRequestStock(viewer, item.id))) {
    tools.draftStockRequest = draftStockRequest(deps, budget);
  }

  if (branches.some((item) => canDraftPurchaseOrder(viewer, item.id))) {
    tools.draftPurchaseOrders = draftPurchaseOrders(deps, budget);
  }

  if (branches.some((item) => canSetReorderPoint(viewer, item.id))) {
    tools.draftReorderPoint = draftReorderPoint(deps, budget);
  }

  return tools;
};
