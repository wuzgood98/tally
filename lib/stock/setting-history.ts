/**
 * The history of stock settings: who changed a reorder point or a shelf
 * location, from what to what, and whether through Ask Tally. Rows are
 * written by the functions that change the settings, inside their
 * transaction, so a change that rolls back leaves no history.
 */

import { sql } from "drizzle-orm";

import type { Tx } from "@/lib/db/client";
import { settingChange } from "@/lib/db/schema";
import type { SettingField } from "@/lib/db/schema";
import type { Actor } from "@/lib/permissions";
import type { RecordOptions } from "@/lib/stock/record-options";

/** A setting's value as history keeps it: null is "default" or "none". */
type SettingValue = number | string | null;

export interface SettingEdit {
  readonly field: SettingField;
  readonly from: SettingValue;
  readonly to: SettingValue;
}

interface SettingPlace {
  readonly productId: number;
  /** Null: the product's company default. */
  readonly branchId: string | null;
}

const asText = (value: SettingValue): string | null =>
  value === null ? null : String(value);

/**
 * Writes one row per edit that changed something; an edit to the same value
 * writes nothing.
 */
export const recordSettingChanges = async (
  tx: Tx,
  actor: Actor,
  place: SettingPlace,
  edits: readonly SettingEdit[],
  { source }: Required<RecordOptions>
): Promise<void> => {
  const rows = edits.flatMap((edit) => {
    const oldValue = asText(edit.from);
    const newValue = asText(edit.to);

    return oldValue === newValue
      ? []
      : [
          {
            branchId: place.branchId,
            changedById: actor.id,
            // When this statement runs, after the row lock: now() is the
            // transaction's start, so a save that waited on another would
            // look older than the change it follows.
            createdAt: sql`statement_timestamp()`,
            field: edit.field,
            newValue,
            oldValue,
            productId: place.productId,
            source,
          },
        ];
  });

  if (rows.length === 0) {
    return;
  }

  await tx.insert(settingChange).values(rows);
};
