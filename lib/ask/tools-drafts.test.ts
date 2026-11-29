import { describe, expect, it } from "vitest";

import type {
  AskBranch,
  AskContext,
  AskRefusal,
  AskScope,
} from "@/lib/ask/context";
import type { AskData, ProductInfo } from "@/lib/ask/data";
import {
  ASK_MAX_DRAFT_LINES,
  ASK_MAX_DRAFTS,
  draftEditHref,
} from "@/lib/ask/drafts";
import type { AskDraft, AskDraftsResult } from "@/lib/ask/drafts";
import { askTools } from "@/lib/ask/tools";
import { newDraftBudget } from "@/lib/ask/tools-drafts";
import type { Actor } from "@/lib/permissions";
import type { ReorderLine } from "@/lib/queries/overview";
import { fakeData } from "@/test/ask-data";

const BRANCHES: readonly AskBranch[] = [
  { city: "Kumasi", id: "KSI", kind: "store", name: "Kumasi (Ahinsan)" },
  { city: "Accra", id: "SPX", kind: "store", name: "Spintex" },
  {
    city: "Tema",
    id: "TMA",
    kind: "warehouse",
    name: "Tema Distribution Centre",
  },
];

const admin: Actor = { branchId: null, id: "a", role: "admin" };
const manager: Actor = { branchId: "SPX", id: "m", role: "manager" };
const storekeeper: Actor = { branchId: "SPX", id: "s", role: "storekeeper" };

const SPINTEX: AskScope = { branchId: "SPX", kind: "branch" };

const contextFor = (viewer: Actor, scope: AskScope = SPINTEX): AskContext => ({
  branches: BRANCHES,
  now: new Date("2026-11-15T12:00:00Z"),
  scope,
  viewer,
});

const low = (overrides: Partial<ReorderLine>): ReorderLine => ({
  branchId: "SPX",
  branchName: "Spintex",
  categoryName: "Rice & grains",
  inTransit: 0,
  name: "Rice 5kg",
  onHand: 2,
  onOrder: 0,
  productId: 1,
  reorderPoint: 10,
  requested: 0,
  sku: "RICE-5",
  supplierId: 1,
  supplierName: "Accra Foods",
  ...overrides,
});

const productInfo = (overrides: Partial<ProductInfo>): ProductInfo => ({
  active: true,
  categoryName: "Rice & grains",
  defaultSupplierId: 1,
  id: 1,
  name: "Rice 5kg",
  reorderPoint: 10,
  sellPrice: 15_050,
  sku: "RICE-5",
  supplierName: "Accra Foods",
  unit: "each",
  ...overrides,
});

const draftingFor = (
  viewer: Actor,
  answers: Partial<AskData> = {},
  scope?: AskScope
) => {
  const fake = fakeData(answers);

  const tools = askTools(
    { context: contextFor(viewer, scope), data: fake.data },
    newDraftBudget()
  );

  if (tools === null) {
    throw new Error("Expected tools for this viewer");
  }

  return { ...fake, tools };
};

type DraftAnswer = AskDraftsResult | AskRefusal | undefined;

/** A draft tool's answer, failing the test on a refusal. */
const draftsOf = (result: DraftAnswer): AskDraftsResult => {
  if (result === undefined || "error" in result) {
    throw new Error(`Expected drafts, got ${JSON.stringify(result)}`);
  }

  return result;
};

/** A draft tool's refusal, failing the test on drafts. */
const refusalOf = (result: DraftAnswer): string => {
  if (result === undefined || !("error" in result)) {
    throw new Error(`Expected a refusal, got ${JSON.stringify(result)}`);
  }

  return result.error;
};

const reasons = (result: AskDraftsResult): string[] =>
  result.skipped.map((item) => `${item.name} ${item.reason}`);

const levels: AskData["productLevels"] = async () =>
  await Promise.resolve([
    {
      binLocation: "A3",
      branchId: "SPX",
      onHand: 4,
      reorderOverride: 25,
      stocked: true,
    },
  ]);

describe("who gets the draft tools", () => {
  it("offers none while drafting is off", () => {
    const tools = askTools({
      context: contextFor(admin),
      data: fakeData().data,
    });

    expect(tools?.draftStockRequest).toBeUndefined();
    expect(tools?.draftPurchaseOrders).toBeUndefined();
    expect(tools?.draftReorderPoint).toBeUndefined();
  });

  it("offers none to a storekeeper, who can't make these changes", () => {
    const { tools } = draftingFor(storekeeper);

    expect(tools.draftStockRequest).toBeUndefined();
    expect(tools.draftPurchaseOrders).toBeUndefined();
    expect(tools.draftReorderPoint).toBeUndefined();
  });

  it("offers all three to managers and head office", () => {
    for (const viewer of [manager, admin]) {
      const { tools } = draftingFor(viewer);

      expect(tools.draftStockRequest).toBeDefined();
      expect(tools.draftPurchaseOrders).toBeDefined();
      expect(tools.draftReorderPoint).toBeDefined();
    }
  });

  it("only reads: the data port has nothing that writes", () => {
    expect(Object.keys(fakeData().data).toSorted()).toEqual([
      "bestSellers",
      "product",
      "productInTransit",
      "productLevels",
      "productOnOrder",
      "productRequested",
      "productUnitsSold",
      "purchaseOrders",
      "receipts",
      "reorderLines",
      "searchProducts",
      "sellers",
      "shrinkage",
      "stockRequests",
      "stockTotals",
      "stockValue",
      "todaySales",
      "transfers",
    ]);
  });
});

describe("draftStockRequest", () => {
  it("drafts what's low at the store, at the top-up quantity", async () => {
    const { calls, tools } = draftingFor(manager, {
      reorderLines: async () =>
        await Promise.resolve([
          low({ inTransit: 3, onHand: 2 }),
          low({
            name: "Kettle",
            onHand: 15,
            productId: 2,
            requested: 10,
            sku: "KET-1",
          }),
        ]),
    });

    const result = draftsOf(await tools.draftStockRequest?.run({}));

    expect(calls).toEqual([{ args: [SPINTEX], name: "reorderLines" }]);
    expect(result.drafts).toEqual([
      {
        branchId: "SPX",
        branchName: "Spintex",
        kind: "stock_request",
        // 2 × 10 − 2 on hand − 3 on the way.
        lines: [
          { name: "Rice 5kg", productId: 1, quantity: 15, sku: "RICE-5" },
        ],
        warehouseName: "Tema Distribution Centre",
      },
    ]);
    expect(reasons(result)).toEqual([
      "Kettle already has enough on the way, on order or requested to reach its top-up",
    ]);
    expect(result.say).toContain("Confirm");
    expect(result.say).toContain("a stock request for Spintex with 1 line");
  });

  it("uses a stated quantity, and asks for one when there's no suggestion", async () => {
    const { tools } = draftingFor(manager, {
      product: async (id) =>
        await Promise.resolve(
          productInfo({ id, name: id === 1 ? "Rice 5kg" : "Kettle" })
        ),
    });

    const result = draftsOf(
      await tools.draftStockRequest?.run({
        products: [{ productId: 1, quantity: 40 }, { productId: 2 }],
      })
    );

    expect(result.drafts[0]).toMatchObject({
      lines: [{ productId: 1, quantity: 40 }],
    });
    expect(reasons(result)).toEqual([
      "Kettle isn't low at Spintex, so there's no suggested quantity: ask how many",
    ]);
  });

  it("leaves out discontinued and unknown products", async () => {
    const { tools } = draftingFor(manager, {
      product: async (id) =>
        await Promise.resolve(id === 1 ? productInfo({ active: false }) : null),
    });

    const result = draftsOf(
      await tools.draftStockRequest?.run({
        products: [
          { productId: 1, quantity: 5 },
          { productId: 9, quantity: 5 },
        ],
      })
    );

    expect(result.drafts).toEqual([]);
    expect(result.skipped.map((item) => item.reason)).toEqual([
      "is discontinued",
      "doesn't exist",
    ]);
  });

  it(`counts the low products past ${ASK_MAX_DRAFT_LINES} lines as left out`, async () => {
    const extra = 3;

    const { tools } = draftingFor(manager, {
      reorderLines: async () =>
        await Promise.resolve(
          Array.from({ length: ASK_MAX_DRAFT_LINES + extra }, (_, index) =>
            low({ name: `Product ${index + 1}`, productId: index + 1 })
          )
        ),
    });

    const result = draftsOf(await tools.draftStockRequest?.run({}));

    const lines = result.drafts.flatMap((draft) =>
      draft.kind === "stock_request" ? draft.lines : []
    );

    expect(lines).toHaveLength(ASK_MAX_DRAFT_LINES);
    expect(result.say).toContain("Say 3 products were left out, and why.");
    expect(result.say).toContain("3 low products of those didn't fit");
  });

  it("refuses another store for a manager, the warehouse, and every branch at once", async () => {
    const { calls, tools } = draftingFor(manager);

    expect(await tools.draftStockRequest?.run({ branch: "Kumasi" })).toEqual({
      error:
        "Only Kumasi (Ahinsan)'s manager, or head office, can request stock for it.",
    });

    const head = draftingFor(admin, {}, { kind: "all" });

    expect(await head.tools.draftStockRequest?.run({})).toEqual({
      error: "Ask which branch the request is for.",
    });
    expect(
      refusalOf(await head.tools.draftStockRequest?.run({ branch: "Tema" }))
    ).toBe(
      "Requests go from a store to the warehouse, and Tema Distribution Centre isn't a store."
    );
    expect(calls).toEqual([]);
  });
});

describe("draftPurchaseOrders", () => {
  it("drafts one order per usual supplier and leaves out lines without one", async () => {
    const { tools } = draftingFor(manager, {
      reorderLines: async () =>
        await Promise.resolve([
          low({ productId: 1 }),
          low({
            name: "Malta",
            productId: 2,
            sku: "MAL-1",
            supplierId: 2,
            supplierName: "Volta Beverages",
          }),
          low({ name: "Rice 1kg", productId: 3, sku: "RICE-1" }),
          low({
            name: "Soap",
            productId: 4,
            supplierId: null,
            supplierName: null,
          }),
        ]),
    });

    const result = draftsOf(await tools.draftPurchaseOrders?.run({}));

    expect(
      result.drafts.map((draft) =>
        draft.kind === "purchase_order"
          ? [draft.supplierName, draft.lines.map((line) => line.productId)]
          : null
      )
    ).toEqual([
      ["Accra Foods", [1, 3]],
      ["Volta Beverages", [2]],
    ]);
    expect(result.skipped).toEqual([
      { name: "Soap", reason: "has no usual supplier" },
    ]);
  });

  it(`holds at most ${ASK_MAX_DRAFTS} drafts across one answer`, async () => {
    const { tools } = draftingFor(admin, {
      reorderLines: async () =>
        await Promise.resolve(
          [1, 2, 3, 4].map((supplierId) =>
            low({
              name: `Line ${supplierId}`,
              productId: supplierId,
              supplierId,
              supplierName: `Supplier ${supplierId}`,
            })
          )
        ),
    });

    const result = draftsOf(await tools.draftPurchaseOrders?.run({}));

    expect(result.drafts).toHaveLength(ASK_MAX_DRAFTS);
    expect(reasons(result)).toEqual([
      `Line 4 is from Supplier 4, beyond this answer's ${ASK_MAX_DRAFTS} drafts`,
    ]);
    expect(result.say).toContain("ask again");
    expect(refusalOf(await tools.draftStockRequest?.run({}))).toContain(
      `already holds ${ASK_MAX_DRAFTS} drafts`
    );
  });
});

describe("draftReorderPoint", () => {
  it("drafts the change from the branch's own reorder point", async () => {
    const { tools } = draftingFor(manager, {
      product: async () => await Promise.resolve(productInfo({})),
      productLevels: levels,
    });

    const result = draftsOf(
      await tools.draftReorderPoint?.run({ productId: 1, reorderPoint: 40 })
    );

    expect(result.drafts).toEqual([
      {
        branchId: "SPX",
        branchName: "Spintex",
        from: 25,
        kind: "reorder_point",
        productId: 1,
        productName: "Rice 5kg",
        sku: "RICE-5",
        to: 40,
      },
    ]);
  });

  it("falls back to the product's reorder point, and refuses no change", async () => {
    const { tools } = draftingFor(manager, {
      product: async () => await Promise.resolve(productInfo({})),
    });

    expect(
      await tools.draftReorderPoint?.run({ productId: 1, reorderPoint: 10 })
    ).toEqual({
      error: "Rice 5kg's reorder point at Spintex is already 10.",
    });
  });

  it("refuses a discontinued product", async () => {
    const { tools } = draftingFor(manager, {
      product: async () =>
        await Promise.resolve(productInfo({ active: false })),
    });

    expect(
      await tools.draftReorderPoint?.run({ productId: 1, reorderPoint: 40 })
    ).toEqual({
      error: "Rice 5kg is discontinued, so it has no reorder point to change.",
    });
  });
});

describe("draftEditHref", () => {
  const lines = [
    { name: "Rice 5kg", productId: 1, quantity: 15, sku: "RICE-5" },
    { name: "Kettle", productId: 2, quantity: 3, sku: "KET-1" },
  ];

  it("opens each draft's form, filled in", () => {
    const drafts: AskDraft[] = [
      {
        branchId: "SPX",
        branchName: "Spintex",
        kind: "stock_request",
        lines,
        warehouseName: "Tema",
      },
      {
        branchId: "SPX",
        branchName: "Spintex",
        kind: "purchase_order",
        lines,
        supplierId: 4,
        supplierName: "Accra Foods",
      },
      {
        branchId: "SPX",
        branchName: "Spintex",
        from: 10,
        kind: "reorder_point",
        productId: 7,
        productName: "Rice",
        sku: "R",
        to: 20,
      },
    ];

    expect(drafts.map(draftEditHref)).toEqual([
      "/requests/new?branch=SPX&lines=1%3A15%2C2%3A3",
      "/purchase-orders/new?branch=SPX&lines=1%3A15%2C2%3A3&supplier=4",
      "/products/7",
    ]);
  });
});
