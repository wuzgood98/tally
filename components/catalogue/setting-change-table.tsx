import { ViaAskTally } from "@/components/ask/via-ask-tally";
import { Table, Td, Th } from "@/components/ui/table";
import type { SettingField } from "@/lib/db/schema";
import { formatCount, formatDateTime, isoString } from "@/lib/format";
import type { SettingChangeRow } from "@/lib/queries/setting-changes";

const FIELD_LABELS = {
  bin_location: "Shelf location",
  reorder_point: "Reorder point",
} as const satisfies Record<SettingField, string>;

/**
 * A value as history keeps it. A branch's empty reorder point is the
 * company default, named without a figure: the default may have differed
 * then.
 */
const Value = ({
  field,
  value,
}: {
  readonly field: SettingField;
  readonly value: string | null;
}) => {
  if (value === null) {
    return (
      <span className="text-ink-3">
        {field === "reorder_point" ? "Company default" : "None"}
      </span>
    );
  }

  return field === "reorder_point" ? (
    <span className="figures">{formatCount(Number(value))}</span>
  ) : (
    <span className="font-mono text-xs">{value}</span>
  );
};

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
            {row.branchName ?? (
              <span className="text-ink-2">Company default</span>
            )}
          </Td>
          <Td nowrap>{FIELD_LABELS[row.field]}</Td>
          <Td nowrap>
            <Value field={row.field} value={row.oldValue} />
            <span aria-hidden="true" className="text-ink-3 px-1.5">
              →
            </span>
            <span className="sr-only"> to </span>
            <Value field={row.field} value={row.newValue} />
          </Td>
          <Td tone="muted" nowrap>
            {row.userName}
            {row.source === "ask" ? (
              <span className="ms-2">
                <ViaAskTally />
              </span>
            ) : null}
          </Td>
        </tr>
      ))}
    </tbody>
  </Table>
);
