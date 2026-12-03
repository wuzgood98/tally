import type { ReactNode } from "react";

import { ViaAskTally } from "@/components/ask/via-ask-tally";
import { Table, Td, Th } from "@/components/ui/table";
import type { SettingField } from "@/lib/db/schema";
import { formatCount, formatDateTime, isoString } from "@/lib/format";
import type { SettingChangeRow } from "@/lib/queries/setting-changes";

interface FieldDisplay {
  readonly label: string;
  /** What an empty value means for this field. */
  readonly empty: string;
  readonly render: (value: string) => ReactNode;
}

/**
 * How each setting reads in history. A branch's empty reorder point is the
 * company default, named without a figure: the default may have differed
 * then.
 */
const FIELDS = {
  bin_location: {
    empty: "None",
    label: "Shelf location",
    render: (value) => <span className="font-mono text-xs">{value}</span>,
  },
  reorder_point: {
    empty: "Company default",
    label: "Reorder point",
    render: (value) => (
      <span className="figures">{formatCount(Number(value))}</span>
    ),
  },
} as const satisfies Record<SettingField, FieldDisplay>;

/** "Company default" or "None": set apart from a value someone typed. */
const QUIET = "text-ink-2";

/** One side of a change, as history keeps it. */
const SettingValue = ({
  field,
  value,
}: {
  readonly field: SettingField;
  readonly value: string | null;
}) =>
  value === null ? (
    <span className={QUIET}>{FIELDS[field].empty}</span>
  ) : (
    FIELDS[field].render(value)
  );

interface SettingChangeTableProps {
  readonly rows: readonly SettingChangeRow[];
  readonly caption: string;
}

/** Who changed a reorder point or shelf location, from what to what. */
export const SettingChangeTable = ({
  rows,
  caption,
}: SettingChangeTableProps) => (
  <Table>
    <caption className="sr-only">{caption}</caption>
    <thead>
      <tr>
        <Th>When</Th>
        <Th>Where</Th>
        <Th>What</Th>
        <Th>Change</Th>
        <Th>By</Th>
      </tr>
    </thead>
    <tbody>
      {rows.map((row) => (
        <tr key={row.id}>
          <Td tone="muted" nowrap>
            <time className="tabular" dateTime={isoString(row.createdAt)}>
              {formatDateTime(row.createdAt)}
            </time>
          </Td>
          <Td nowrap>
            {row.branchName ?? <span className={QUIET}>Company default</span>}
          </Td>
          <Td nowrap>{FIELDS[row.field].label}</Td>
          <Td nowrap>
            <SettingValue field={row.field} value={row.oldValue} />
            <span aria-hidden="true" className="text-ink-3 px-1.5">
              →
            </span>
            <span className="sr-only"> to </span>
            <SettingValue field={row.field} value={row.newValue} />
          </Td>
          <Td tone="muted" nowrap>
            {row.userName}
            {row.source === "ask" ? (
              <>
                {" · "}
                <ViaAskTally />
              </>
            ) : null}
          </Td>
        </tr>
      ))}
    </tbody>
  </Table>
);
