/**
 * The seed's setting changes: a handful of reorder-point and shelf moves
 * through the real functions, so the product page's "Setting changes" has
 * something to show, one of them confirmed from an Ask Tally draft. Fixed
 * days and products, no randomness: the rest of the seed stays as it was.
 */

import { and, desc, eq, gt } from "drizzle-orm";

import {
  setReorderPoint,
  setStockSettings,
  updateProduct,
} from "@/lib/catalogue";
import type { Db } from "@/lib/db/client";
import { product, settingChange, stockLevel } from "@/lib/db/schema";
import type { Actor } from "@/lib/permissions";

const DAY_MS = 86_400_000;

/** One scripted change; `product` indexes the seeded catalogue. */
type SettingScript =
  | {
      readonly kind: "branch_reorder";
      readonly branchId: string;
      readonly product: number;
      /** Times the product's default; null goes back to the default. */
      readonly times: number | null;
      readonly viaAsk: boolean;
    }
  | {
      readonly kind: "shelf";
      readonly branchId: string;
      readonly product: number;
      readonly bay: number;
    }
  | {
      readonly kind: "default_reorder";
      readonly product: number;
      readonly add: number;
    };

export interface SettingEvent {
  readonly at: Date;
  readonly kind: "setting";
  readonly script: SettingScript;
}

const SCRIPT: readonly {
  readonly day: number;
  /** Minutes after midnight, Accra time (GMT). */
  readonly minutes: number;
  readonly script: SettingScript;
}[] = [
  {
    day: 8,
    minutes: 9 * 60 + 20,
    script: {
      branchId: "SPX",
      kind: "branch_reorder",
      product: 0,
      times: 1.5,
      viaAsk: false,
    },
  },
  {
    day: 13,
    minutes: 15 * 60 + 5,
    script: { bay: 20, branchId: "SPX", kind: "shelf", product: 0 },
  },
  {
    day: 19,
    minutes: 11 * 60 + 40,
    script: { add: 5, kind: "default_reorder", product: 3 },
  },
  {
    day: 26,
    minutes: 10 * 60 + 15,
    script: {
      branchId: "KSI",
      kind: "branch_reorder",
      product: 2,
      times: 2,
      viaAsk: true,
    },
  },
  {
    day: 27,
    minutes: 16 * 60 + 50,
    script: {
      branchId: "SPX",
      kind: "branch_reorder",
      product: 0,
      times: null,
      viaAsk: false,
    },
  },
];

/** The scripted changes, timed from the start of the seed's history. */
export const planSettingChanges = (startOfHistory: number): SettingEvent[] =>
  SCRIPT.map(({ day, minutes, script }) => ({
    at: new Date(
      Math.floor((startOfHistory + day * DAY_MS) / DAY_MS) * DAY_MS +
        minutes * 60_000
    ),
    kind: "setting",
    script,
  }));

interface SettingPeople {
  readonly managers: ReadonlyMap<string, Actor>;
  readonly headOffice: Actor;
}

interface SeededItem {
  readonly id: number;
  readonly reorder: number;
  readonly categoryIndex: number;
}

const carryOut = async (
  db: Db,
  people: SettingPeople,
  products: readonly SeededItem[],
  script: SettingScript
): Promise<void> => {
  const item = products[script.product];

  if (item === undefined) {
    return;
  }

  if (script.kind === "default_reorder") {
    const [row] = await db
      .select()
      .from(product)
      .where(eq(product.id, item.id));

    if (row === undefined) {
      return;
    }

    await updateProduct(db, people.headOffice, item.id, {
      active: row.active,
      barcode: row.barcode,
      categoryId: row.categoryId,
      defaultSupplierId: row.defaultSupplierId,
      name: row.name,
      reorderPoint: row.reorderPoint + script.add,
      sellPrice: row.sellPrice,
      sku: row.sku,
      unit: row.unit,
    });

    return;
  }

  const manager = people.managers.get(script.branchId);

  if (manager === undefined) {
    return;
  }

  const [level] = await db
    .select({
      binLocation: stockLevel.binLocation,
      reorderPoint: stockLevel.reorderPoint,
    })
    .from(stockLevel)
    .where(
      and(
        eq(stockLevel.branchId, script.branchId),
        eq(stockLevel.productId, item.id)
      )
    );

  // Not a line this store carries: saving would add it, so leave it be.
  if (level === undefined) {
    return;
  }

  if (script.kind === "shelf") {
    const shelf = (bay: number): string =>
      `A${item.categoryIndex + 1}-${bay}-1`;

    // A move to where it already sits would record nothing: take the next bay.
    const binLocation =
      shelf(script.bay) === level.binLocation
        ? shelf(script.bay + 1)
        : shelf(script.bay);

    // The form sends both fields: the reorder point goes back as it is.
    await setStockSettings(db, manager, {
      binLocation,
      branchId: script.branchId,
      productId: item.id,
      reorderPoint: level.reorderPoint,
    });

    return;
  }

  await setReorderPoint(
    db,
    manager,
    {
      branchId: script.branchId,
      productId: item.id,
      reorderPoint:
        script.times === null ? null : Math.round(item.reorder * script.times),
    },
    { source: script.viaAsk ? "ask" : "form" }
  );
};

/**
 * Runs one scripted change and dates its history rows to the event, as the
 * seed's other history is. Rows are dated by id, so events must run in time
 * order (they do: `runHistory` takes them sorted).
 */
export const runSettingEvent = async (
  db: Db,
  people: SettingPeople,
  products: readonly SeededItem[],
  event: SettingEvent
): Promise<void> => {
  const [last] = await db
    .select({ id: settingChange.id })
    .from(settingChange)
    .orderBy(desc(settingChange.id))
    .limit(1);

  await carryOut(db, people, products, event.script);
  await db
    .update(settingChange)
    .set({ createdAt: event.at })
    .where(gt(settingChange.id, last?.id ?? 0));
};
