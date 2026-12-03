// @vitest-environment jsdom
import "@/test/dom";
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import type { SettingChangeRow } from "@/lib/queries/setting-changes";

import { SettingChangeTable } from "./setting-change-table";

const AT = new Date("2026-12-01T10:30:00Z");

const ROWS: readonly SettingChangeRow[] = [
  {
    branchName: "Spintex",
    createdAt: AT,
    field: "reorder_point",
    id: 3,
    newValue: "24",
    oldValue: null,
    source: "ask",
    userName: "Ama Mensah",
  },
  {
    branchName: "Spintex",
    createdAt: AT,
    field: "bin_location",
    id: 2,
    newValue: null,
    oldValue: "A3-12",
    source: "form",
    userName: "Ama Mensah",
  },
  {
    branchName: null,
    createdAt: AT,
    field: "reorder_point",
    id: 1,
    newValue: "15",
    oldValue: "12",
    source: "form",
    userName: "Efua Asante",
  },
];

const rowTexts = (): string[] =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent ?? "");

it("reads each change as where, what, old → new and who", () => {
  render(<SettingChangeTable caption="Setting changes" rows={ROWS} />);

  const [askRow, shelfRow, defaultRow] = rowTexts();

  expect(askRow).toContain("Reorder point");
  expect(askRow).toContain("Company default→ to 24");
  expect(askRow).toContain("via Ask Tally");
  expect(shelfRow).toContain("Shelf location");
  expect(shelfRow).toContain("A3-12→ to None");
  expect(shelfRow).not.toContain("via Ask Tally");
  expect(defaultRow).toContain("Company default");
  expect(defaultRow).toContain("12→ to 15");
});

it("names the table for screen readers", () => {
  render(
    <SettingChangeTable caption="Setting changes for Kettle" rows={ROWS} />
  );

  const table = screen.getByRole("table", {
    name: "Setting changes for Kettle",
  });

  expect(within(table).getAllByRole("row")).toHaveLength(ROWS.length + 1);
});
