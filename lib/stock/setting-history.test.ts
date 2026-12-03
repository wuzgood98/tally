import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  setReorderPoint,
  setStockSettings,
  updateProduct,
} from "@/lib/catalogue";
import { product, settingChange, stockLevel } from "@/lib/db/schema";
import { createTestWorld, KUMASI, SPINTEX } from "@/test/db";
import type { TestWorld } from "@/test/db";

let world: TestWorld;

beforeAll(async () => {
  world = await createTestWorld();
});

afterAll(async () => {
  await world.connection.close();
});

const changesOf = async (productId: number) =>
  await world.db
    .select({
      branchId: settingChange.branchId,
      by: settingChange.changedById,
      field: settingChange.field,
      from: settingChange.oldValue,
      source: settingChange.source,
      to: settingChange.newValue,
    })
    .from(settingChange)
    .where(eq(settingChange.productId, productId))
    .orderBy(asc(settingChange.id));

describe("setting history", () => {
  it("records each branch setting that changed, and only those", async () => {
    const productId = world.products.kettle;

    const save = async (
      reorderPoint: number | null,
      binLocation: string | null
    ): Promise<void> => {
      await setStockSettings(world.db, world.spintexManager, {
        binLocation,
        branchId: SPINTEX,
        productId,
        reorderPoint,
      });
    };

    await save(6, "A3-12");
    await save(6, "A3-12");
    await save(9, "A3-12");
    await save(null, null);

    const by = world.spintexManager.id;
    const at = { branchId: SPINTEX, by, source: "form" };
    const changes = await changesOf(productId);

    expect(changes.filter((change) => change.branchId === SPINTEX)).toEqual([
      { ...at, field: "reorder_point", from: null, to: "6" },
      { ...at, field: "bin_location", from: null, to: "A3-12" },
      { ...at, field: "reorder_point", from: "6", to: "9" },
      { ...at, field: "reorder_point", from: "9", to: null },
      { ...at, field: "bin_location", from: "A3-12", to: null },
    ]);
  });

  it("marks a change made through Ask Tally", async () => {
    await setStockSettings(
      world.db,
      world.kumasiManager,
      {
        binLocation: null,
        branchId: KUMASI,
        productId: world.products.rice,
        reorderPoint: 40,
      },
      { source: "ask" }
    );

    expect(await changesOf(world.products.rice)).toEqual([
      {
        branchId: KUMASI,
        by: world.kumasiManager.id,
        field: "reorder_point",
        from: null,
        source: "ask",
        to: "40",
      },
    ]);
  });

  it("moves only the reorder point, keeping a shelf move made meanwhile", async () => {
    const productId = world.products.kettle;

    await setStockSettings(world.db, world.kumasiManager, {
      binLocation: "C1",
      branchId: KUMASI,
      productId,
      reorderPoint: 2,
    });
    await setStockSettings(world.db, world.kumasiManager, {
      binLocation: "C2",
      branchId: KUMASI,
      productId,
      reorderPoint: 2,
    });
    await setReorderPoint(
      world.db,
      world.kumasiManager,
      { branchId: KUMASI, productId, reorderPoint: 7 },
      { source: "ask" }
    );

    const [level] = await world.db
      .select({ binLocation: stockLevel.binLocation })
      .from(stockLevel)
      .where(
        and(
          eq(stockLevel.branchId, KUMASI),
          eq(stockLevel.productId, productId)
        )
      );

    const changes = await changesOf(productId);
    const atKumasi = changes.filter((change) => change.branchId === KUMASI);

    expect(level?.binLocation).toBe("C2");
    expect(atKumasi.at(-1)).toEqual({
      branchId: KUMASI,
      by: world.kumasiManager.id,
      field: "reorder_point",
      from: "2",
      source: "ask",
      to: "7",
    });
    expect(atKumasi).toHaveLength(4);
  });

  it("records nothing when the change is refused", async () => {
    const before = await changesOf(world.products.old);

    await expect(
      setStockSettings(world.db, world.spintexStorekeeper, {
        binLocation: "Z9",
        branchId: SPINTEX,
        productId: world.products.old,
        reorderPoint: 3,
      })
    ).rejects.toMatchObject({ code: "forbidden" });

    expect(await changesOf(world.products.old)).toEqual(before);
  });

  it("records the company default when head office changes it", async () => {
    const productId = world.products.old;

    const [row] = await world.db
      .select()
      .from(product)
      .where(eq(product.id, productId));

    if (row === undefined) {
      throw new Error("The test world has no old product.");
    }

    const edit = async (reorderPoint: number): Promise<void> => {
      await updateProduct(world.db, world.admin, productId, {
        active: row.active,
        barcode: row.barcode,
        categoryId: row.categoryId,
        defaultSupplierId: row.defaultSupplierId,
        name: row.name,
        reorderPoint,
        sellPrice: row.sellPrice,
        sku: row.sku,
        unit: row.unit,
      });
    };

    await edit(row.reorderPoint);
    await edit(row.reorderPoint + 5);

    const changes = await changesOf(productId);

    expect(changes.filter((change) => change.branchId === null)).toEqual([
      {
        branchId: null,
        by: world.admin.id,
        field: "reorder_point",
        from: String(row.reorderPoint),
        source: "form",
        to: String(row.reorderPoint + 5),
      },
    ]);
  });
});
