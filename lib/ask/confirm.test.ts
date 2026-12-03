import { and, asc, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { confirmDraft } from "@/lib/ask/confirm";
import type { AskDraft, AskDraftOutcome } from "@/lib/ask/drafts";
import { setStockSettings } from "@/lib/catalogue";
import {
  branch,
  purchaseOrder,
  settingChange,
  stockLevel,
  stockRequest,
} from "@/lib/db/schema";
import { createTestWorld, KUMASI, SPINTEX } from "@/test/db";
import type { TestWorld } from "@/test/db";

let world: TestWorld;

const ON = { draftsOn: true };

beforeAll(async () => {
  world = await createTestWorld();
  await world.db.insert(branch).values({
    address: "Harbour Road",
    city: "Tema",
    id: "TMA",
    kind: "warehouse",
    name: "Tema Distribution Centre",
    region: "Greater Accra",
  });
});

afterAll(async () => {
  await world.connection.close();
});

const requestDraft = (
  branchId = SPINTEX
): Extract<AskDraft, { kind: "stock_request" }> => ({
  branchId,
  branchName: "Spintex",
  kind: "stock_request",
  lines: [
    { name: "Rice", productId: world.products.rice, quantity: 12, sku: "R" },
  ],
  warehouseName: "Tema Distribution Centre",
});

const orderDraft = (): AskDraft => ({
  branchId: SPINTEX,
  branchName: "Spintex",
  kind: "purchase_order",
  lines: [
    { name: "Rice", productId: world.products.rice, quantity: 30, sku: "R" },
  ],
  supplierId: world.supplierId,
  supplierName: "Supplier",
});

const errorOf = (outcome: AskDraftOutcome): string =>
  outcome.ok ? "" : outcome.error;

const labelOf = (outcome: AskDraftOutcome): string =>
  outcome.ok ? outcome.label : outcome.error;

const requestCount = async (): Promise<number> => {
  const [row] = await world.db.select({ total: count() }).from(stockRequest);

  return row?.total ?? 0;
};

describe("confirmDraft", () => {
  it("makes nothing while drafting is off", async () => {
    const before = await requestCount();

    const outcome = await confirmDraft(
      world.db,
      world.spintexManager,
      requestDraft(),
      { draftsOn: false }
    );

    expect(errorOf(outcome)).toContain("turned drafting off");
    expect(await requestCount()).toBe(before);
  });

  it("is never for a cashier", async () => {
    expect(
      await confirmDraft(world.db, world.spintexCashier, requestDraft(), ON)
    ).toMatchObject({ ok: false });
  });

  it("checks the person's permissions as the form does", async () => {
    const before = await requestCount();

    expect(
      await confirmDraft(world.db, world.kumasiManager, requestDraft(), ON)
    ).toEqual({
      error:
        "Only this store's manager, or head office, can request stock for it.",
      ok: false,
    });
    expect(
      await confirmDraft(world.db, world.spintexStorekeeper, requestDraft(), ON)
    ).toMatchObject({ ok: false });
    expect(await requestCount()).toBe(before);
  });

  it("refuses a draft it can't read", async () => {
    expect(
      await confirmDraft(
        world.db,
        world.spintexManager,
        { ...requestDraft(), lines: [] },
        ON
      )
    ).toEqual({
      error: "That draft can't be read. Use Edit in form.",
      ok: false,
    });
  });

  it("raises the request, marked as from Ask Tally", async () => {
    const outcome = await confirmDraft(
      world.db,
      world.spintexManager,
      requestDraft(),
      ON
    );

    expect(labelOf(outcome)).toMatch(/^REQ-SPX-/u);

    const [row] = await world.db
      .select({ source: stockRequest.source })
      .from(stockRequest)
      .where(eq(stockRequest.branchId, SPINTEX));

    expect(row?.source).toBe("ask");
  });

  it("drafts the purchase order, marked as from Ask Tally", async () => {
    const outcome = await confirmDraft(world.db, world.admin, orderDraft(), ON);

    expect(labelOf(outcome)).toMatch(/^PO-SPX-/u);

    const [row] = await world.db
      .select({ source: purchaseOrder.source, status: purchaseOrder.status })
      .from(purchaseOrder);

    expect(row).toEqual({ source: "ask", status: "draft" });
  });

  it("moves the reorder point and keeps the shelf location", async () => {
    await setStockSettings(world.db, world.kumasiManager, {
      binLocation: "B7",
      branchId: KUMASI,
      productId: world.products.kettle,
      reorderPoint: 5,
    });

    const outcome = await confirmDraft(
      world.db,
      world.kumasiManager,
      {
        branchId: KUMASI,
        branchName: "Kumasi",
        from: 5,
        kind: "reorder_point",
        productId: world.products.kettle,
        productName: "Kettle",
        sku: "K",
        to: 12,
      },
      ON
    );

    expect(outcome).toMatchObject({ ok: true });

    const [row] = await world.db
      .select({
        binLocation: stockLevel.binLocation,
        reorderPoint: stockLevel.reorderPoint,
      })
      .from(stockLevel)
      .where(
        and(
          eq(stockLevel.branchId, KUMASI),
          eq(stockLevel.productId, world.products.kettle)
        )
      );

    expect(row).toEqual({ binLocation: "B7", reorderPoint: 12 });

    const changes = await world.db
      .select({
        field: settingChange.field,
        from: settingChange.oldValue,
        source: settingChange.source,
        to: settingChange.newValue,
      })
      .from(settingChange)
      .where(eq(settingChange.productId, world.products.kettle))
      .orderBy(asc(settingChange.id));

    expect(changes.at(-1)).toEqual({
      field: "reorder_point",
      from: "5",
      source: "ask",
      to: "12",
    });
    expect(changes).toHaveLength(3);
  });
});
