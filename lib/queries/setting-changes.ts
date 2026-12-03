import "server-only";
import { and, desc, eq, isNull, or } from "drizzle-orm";

import { getDb } from "@/lib/db";
import { branch, settingChange, user } from "@/lib/db/schema";
import type { RecordSource, SettingField } from "@/lib/db/schema";

export interface SettingChangeRow {
  readonly id: number;
  readonly createdAt: Date;
  readonly field: SettingField;
  /** Null: the product's company default. */
  readonly branchName: string | null;
  readonly oldValue: string | null;
  readonly newValue: string | null;
  readonly userName: string;
  readonly source: RecordSource;
}

export interface SettingChangeFilter {
  readonly productId: number;
  /** One branch's changes, with the company default's; none for all. */
  readonly branchId?: string;
}

/** A product's latest setting changes, newest first. */
export const listSettingChanges = async (
  filter: SettingChangeFilter,
  limit: number
): Promise<SettingChangeRow[]> =>
  await getDb()
    .select({
      branchName: branch.name,
      createdAt: settingChange.createdAt,
      field: settingChange.field,
      id: settingChange.id,
      newValue: settingChange.newValue,
      oldValue: settingChange.oldValue,
      source: settingChange.source,
      userName: user.name,
    })
    .from(settingChange)
    .innerJoin(user, eq(user.id, settingChange.changedById))
    .leftJoin(branch, eq(branch.id, settingChange.branchId))
    .where(
      and(
        eq(settingChange.productId, filter.productId),
        filter.branchId === undefined
          ? undefined
          : or(
              eq(settingChange.branchId, filter.branchId),
              isNull(settingChange.branchId)
            )
      )
    )
    // Ids follow insertion order; the seed's backdating keeps them in time order too.
    .orderBy(desc(settingChange.id))
    .limit(limit);
