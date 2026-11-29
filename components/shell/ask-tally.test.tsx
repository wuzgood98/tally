// @vitest-environment jsdom
import "@/test/dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ConfirmDraft } from "@/lib/ask/drafts";
import { ASK_QUESTION_MAX_LENGTH } from "@/lib/ask/settings";
import type { PaletteGroup } from "@/lib/palette";
import { askRowLabel } from "@/lib/palette-ask";

import { CommandPalette, PaletteFieldTrigger } from "./command-palette";
import type { AskSettings } from "./command-palette";

const GROUPS: PaletteGroup[] = [
  {
    commands: [
      {
        href: "/low-stock",
        icon: "low-stock",
        kind: "link",
        label: "Low stock",
        value: "go:/low-stock",
      },
    ],
    label: "Go to",
  },
];

const SUGGESTIONS = ["What's running low at Spintex?", "What sold best?"];

const confirmAskDraft = vi.fn<ConfirmDraft>();

const renderPalette = (ask: AskSettings | null) =>
  render(
    <CommandPalette
      ask={ask}
      onConfirmDraft={confirmAskDraft}
      branches={[]}
      groups={GROUPS}
      onNavigate={() => {
        /* links in answers navigate through next/link */
      }}
      onSetTheme={() => {
        /* not under test */
      }}
      onSignOut={vi.fn(async () => {
        await Promise.resolve();
      })}
      onSwitchScope={vi.fn(async () => {
        await Promise.resolve();
      })}
      scope="SPX"
      search={async () =>
        await Promise.resolve({ documents: [], products: [] })
      }
      theme="system"
    >
      <PaletteFieldTrigger />
    </CommandPalette>
  );

/** A UI message stream, as the route sends it. */
const streamOf = (chunks: readonly object[]): Response => {
  const body = [
    ...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`),
    "data: [DONE]\n\n",
  ].join("");

  return new Response(body, {
    headers: { "content-type": "text/event-stream" },
    status: 200,
  });
};

const ANSWER = [
  { type: "start" },
  { type: "start-step" },
  {
    dynamic: true,
    input: { branch: "Spintex" },
    toolCallId: "call-1",
    toolName: "lowStock",
    type: "tool-input-available",
  },
  {
    dynamic: true,
    output: {
      covers: "Spintex",
      lines: [{ link: "[Milo 400g](/products/7)" }],
    },
    toolCallId: "call-1",
    type: "tool-output-available",
  },
  { type: "finish-step" },
  { type: "start-step" },
  { id: "t1", type: "text-start" },
  {
    delta: "At Spintex: [Milo 400g](/products/7) is out. See [staff](/staff).",
    id: "t1",
    type: "text-delta",
  },
  { id: "t1", type: "text-end" },
  { type: "finish-step" },
  { type: "finish" },
];

const REQUEST_DRAFT = {
  branchId: "SPX",
  branchName: "Spintex",
  kind: "stock_request",
  lines: [{ name: "Rice 5kg", productId: 7, quantity: 15, sku: "RICE-5" }],
  warehouseName: "Tema Distribution Centre",
};

const DRAFTED = [
  { type: "start" },
  { type: "start-step" },
  {
    dynamic: true,
    input: {},
    toolCallId: "call-1",
    toolName: "draftStockRequest",
    type: "tool-input-available",
  },
  {
    dynamic: true,
    output: { drafts: [REQUEST_DRAFT], say: "", skipped: [] },
    toolCallId: "call-1",
    type: "tool-output-available",
  },
  { type: "finish-step" },
  { type: "start-step" },
  { id: "t1", type: "text-start" },
  {
    delta: "I've drafted a request for Spintex. Press Confirm to send it.",
    id: "t1",
    type: "text-delta",
  },
  { id: "t1", type: "text-end" },
  { type: "finish-step" },
  { type: "finish" },
];

const open = async () => {
  const user = userEvent.setup();
  await user.keyboard("{Control>}k{/Control}");

  return user;
};

afterEach(() => {
  vi.unstubAllGlobals();
  confirmAskDraft.mockReset();
});

describe("Ask Tally in the palette", () => {
  it("opens from ? in an empty palette, with suggested questions", async () => {
    renderPalette({ drafting: false, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "?");

    expect(
      await screen.findByRole("textbox", { name: "Ask Tally a question" })
    ).toBe(document.activeElement);
    expect(screen.getByRole("button", { name: SUGGESTIONS[0] })).toBeTruthy();
  });

  it("carries what was typed over and links only what the tools returned", async () => {
    const fetchMock = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        await Promise.resolve(streamOf(ANSWER))
    );

    vi.stubGlobal("fetch", fetchMock);
    renderPalette({ drafting: false, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "what is low");
    await user.click(
      screen.getByRole("option", { name: "Ask Tally: “what is low”" })
    );

    const log = await screen.findByRole("log", {
      name: "Ask Tally conversation",
    });

    const link = await within(log).findByRole("link", { name: "Milo 400g" });

    expect(link.getAttribute("href")).toBe("/products/7");
    expect(within(log).queryByRole("link", { name: "staff" })).toBeNull();
    expect(within(log).getByText("what is low")).toBeTruthy();

    const [, init] = fetchMock.mock.calls[0] ?? [];
    const { body } = z.object({ body: z.string() }).parse(init);

    expect(body).toContain("what is low");
  });

  it("says when the hour's questions are used up, without a Retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          await Promise.resolve(
            Response.json(
              {
                error: {
                  code: "rate_limited",
                  message:
                    "You've asked 20 questions this hour. Try again at 15 Nov, 14:05.",
                },
              },
              { status: 429 }
            )
          )
      )
    );
    renderPalette({ drafting: false, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "?");
    await user.click(screen.getByRole("button", { name: SUGGESTIONS[0] }));

    expect(
      await screen.findByText(
        "You've asked 20 questions this hour. Try again at 15 Nov, 14:05."
      )
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("says an answer with no words failed, and offers Retry", async () => {
    // Tools ran, then the answer ended without any text.
    const blank = ANSWER.filter(
      (chunk) => !("id" in chunk) || chunk.id !== "t1"
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => await Promise.resolve(streamOf(blank)))
    );
    renderPalette({ drafting: false, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "?");
    await user.click(screen.getByRole("button", { name: SUGGESTIONS[0] }));

    expect(
      await screen.findByText("Ask Tally couldn't answer just now. Try again.")
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("puts a question too long to ask in the box instead of sending it", async () => {
    const fetchMock = vi.fn();

    vi.stubGlobal("fetch", fetchMock);
    renderPalette({ drafting: false, suggestions: SUGGESTIONS });
    const user = await open();
    const long = "x".repeat(ASK_QUESTION_MAX_LENGTH + 20);

    await user.click(await screen.findByRole("combobox"));
    await user.paste(long);
    await user.click(screen.getByRole("option", { name: askRowLabel(long) }));

    const box = await screen.findByRole("textbox", {
      name: "Ask Tally a question",
    });

    expect(box).toHaveProperty("value", long.slice(0, ASK_QUESTION_MAX_LENGTH));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("goes back to the commands with Backspace before anything is asked", async () => {
    renderPalette({ drafting: false, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "?");
    await screen.findByRole("textbox", { name: "Ask Tally a question" });
    await user.keyboard("{Backspace}");

    expect(await screen.findByRole("combobox")).toBe(document.activeElement);
  });

  it("offers nothing when Ask Tally is off", async () => {
    renderPalette(null);
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "zzz");

    expect(screen.queryByRole("option", { name: /Ask Tally/u })).toBeNull();
    expect(await screen.findByText("Nothing matches “zzz”.")).toBeTruthy();
  });

  it("shows a draft as a card, and confirms it only when pressed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => await Promise.resolve(streamOf(DRAFTED)))
    );
    confirmAskDraft.mockResolvedValue({
      href: "/requests/12",
      label: "REQ-SPX-000012",
      ok: true,
    });
    renderPalette({ drafting: true, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "request what's low");
    await user.click(
      screen.getByRole("option", {
        name: "Ask Tally: “request what's low”",
      })
    );

    const card = await screen.findByRole("region", {
      name: "Draft stock request",
    });

    expect(within(card).getByText("Rice 5kg")).toBeTruthy();
    expect(
      within(card)
        .getByRole("link", { name: "Edit in form" })
        .getAttribute("href")
    ).toBe("/requests/new?branch=SPX&lines=7%3A15");
    expect(confirmAskDraft).not.toHaveBeenCalled();
    expect(
      screen.getByText(/nothing changes until you press Confirm/u)
    ).toBeTruthy();

    await user.click(within(card).getByRole("button", { name: "Confirm" }));

    const done = await screen.findByRole("link", { name: "REQ-SPX-000012" });

    expect(done.getAttribute("href")).toBe("/requests/12");
    expect(confirmAskDraft).toHaveBeenCalledWith(REQUEST_DRAFT);
  });

  it("keeps the card open with the reason when Confirm is refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => await Promise.resolve(streamOf(DRAFTED)))
    );
    confirmAskDraft.mockResolvedValue({
      error: "Rice 5kg is discontinued and can't be requested.",
      ok: false,
    });
    renderPalette({ drafting: true, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "request rice");
    await user.click(
      screen.getByRole("option", { name: "Ask Tally: “request rice”" })
    );

    const card = await screen.findByRole("region", {
      name: "Draft stock request",
    });

    await user.click(within(card).getByRole("button", { name: "Confirm" }));

    const alert = await within(card).findByRole("alert");

    expect(alert.textContent).toBe(
      "Rice 5kg is discontinued and can't be requested."
    );

    await user.click(within(card).getByRole("button", { name: "Discard" }));

    expect(
      screen.getByText(
        "Discarded the draft stock request. Nothing was changed."
      )
    ).toBeTruthy();
  });

  it("reopens the card when Confirm gets no answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => await Promise.resolve(streamOf(DRAFTED)))
    );
    confirmAskDraft.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPalette({ drafting: true, suggestions: SUGGESTIONS });
    const user = await open();

    await user.type(await screen.findByRole("combobox"), "request rice");
    await user.click(
      screen.getByRole("option", { name: "Ask Tally: “request rice”" })
    );

    const card = await screen.findByRole("region", {
      name: "Draft stock request",
    });

    await user.click(within(card).getByRole("button", { name: "Confirm" }));

    const alert = await within(card).findByRole("alert");

    expect(alert.textContent).toContain("Tally didn't answer");
    expect(
      within(card)
        .getByRole("button", { name: "Discard" })
        .hasAttribute("disabled")
    ).toBe(false);
    expect(within(card).getByRole("button", { name: "Confirm" })).toBeTruthy();
  });
});
