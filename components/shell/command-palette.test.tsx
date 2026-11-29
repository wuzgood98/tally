// @vitest-environment jsdom
import "@/test/dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createAgent } from "@ui-sdk/react/agent";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/toaster";
import type { PaletteGroup } from "@/lib/palette";
import type { PaletteDocument } from "@/lib/palette-documents";
import type { PaletteResults, PaletteSearch } from "@/lib/palette-results";
import type { PaletteProduct } from "@/lib/palette-search";

import {
  CommandPalette,
  PaletteFieldTrigger,
  PaletteIconTrigger,
} from "./command-palette";
import type { AskSettings } from "./command-palette";

const push = vi.fn((_href: string) => {
  /* records where the palette navigated */
});

const signOut = vi.fn(async () => {
  /* the app's action redirects to /login */
});

const RICE: PaletteProduct = {
  active: true,
  exact: false,
  id: 7,
  name: "Jasmine rice 5 kg",
  onHand: 12,
  sku: "GR-0001",
};

const OLD_KETTLE: PaletteProduct = {
  active: false,
  exact: false,
  id: 9,
  name: "Kettle, old model",
  onHand: null,
  sku: "HK-0009",
};

const matchingProducts = (text: string): PaletteProduct[] => {
  const needle = text.trim().toLowerCase();

  if (needle === "5012345678900") {
    return [{ ...RICE, exact: true }];
  }

  return [RICE, OLD_KETTLE].filter((item) =>
    item.name.toLowerCase().includes(needle)
  );
};

const ORDER: PaletteDocument = {
  detail: "Spintex · Draft",
  exact: false,
  href: "/purchase-orders/3",
  kind: "Purchase order",
  number: "PO-SPX-000012",
};

const matchingDocuments = (text: string): PaletteDocument[] => {
  const needle = text.trim().toUpperCase();

  if (needle === "PO-SPX-000012") {
    return [{ ...ORDER, exact: true }];
  }

  return needle.endsWith("12") ? [ORDER] : [];
};

const search = vi.fn(
  async (text: string): Promise<PaletteResults> =>
    await Promise.resolve({
      documents: matchingDocuments(text),
      products: matchingProducts(text),
    })
);

const switchScope = vi.fn(async (_scope: string) => {
  /* the app's action sets the scope cookie */
});

const setTheme = vi.fn((_theme: string) => {
  /* the app's provider hands it to next-themes */
});

const BRANCHES = [
  { id: "SPX", kind: "store", name: "Spintex" },
  { id: "KSI", kind: "store", name: "Kumasi" },
  { id: "TMA", kind: "warehouse", name: "Tema Distribution Centre" },
] as const;

const GROUPS: PaletteGroup[] = [
  {
    commands: [
      {
        href: "/",
        icon: "overview",
        kind: "link",
        label: "Overview",
        value: "go:/",
      },
      {
        href: "/low-stock",
        icon: "low-stock",
        keywords: ["reorder"],
        kind: "link",
        label: "Low stock",
        shortcut: "alt+shift+l",
        value: "go:/low-stock",
      },
    ],
    label: "Go to",
  },
  {
    commands: [
      {
        href: "/transfers/new",
        icon: "transfers",
        kind: "link",
        label: "New transfer",
        value: "new:transfer",
      },
    ],
    label: "Create",
  },
  {
    commands: [
      {
        icon: "sign-out",
        kind: "sign-out",
        label: "Sign out",
        value: "account:sign-out",
      },
    ],
    label: "Account",
  },
];

const renderPalette = (
  ask: AskSettings | null = null,
  searchWith: PaletteSearch = search
) =>
  render(
    <CommandPalette
      ask={ask}
      groups={GROUPS}
      onNavigate={push}
      onSignOut={signOut}
      branches={BRANCHES}
      onSetTheme={setTheme}
      onSwitchScope={switchScope}
      scope="SPX"
      search={searchWith}
      theme="system"
    >
      <PaletteFieldTrigger />
      <PaletteIconTrigger />
      <Toaster />
    </CommandPalette>
  );

const agent = createAgent();

beforeEach(() => {
  push.mockClear();
  signOut.mockClear();
  search.mockClear();
  switchScope.mockClear();
  setTheme.mockClear();
});

/** The footer: the hidden strip of hints round its "Go to". */
const paletteFooter = (): HTMLElement =>
  screen
    .getByText("Go to", { selector: "span" })
    .closest<HTMLElement>("[aria-hidden]") ?? document.body;

const footerText = (): string => paletteFooter().textContent ?? "";

const isHighlighted = (option: HTMLElement): boolean =>
  Object.hasOwn(option.dataset, "highlighted");

const isOptionHighlighted = (name: string | RegExp): boolean =>
  isHighlighted(screen.getByRole("option", { name }));

const openAndType = async (text: string) => {
  const user = userEvent.setup();
  renderPalette();
  await user.keyboard("{Control>}k{/Control}");
  await user.type(await screen.findByRole("combobox"), text);

  return user;
};

describe("CommandPalette", () => {
  it("opens with Ctrl+K and goes to a page found by a keyword", async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.keyboard("{Control>}k{/Control}");

    const field = await screen.findByRole("combobox", {
      name: "Search or jump to",
    });

    await user.type(field, "reorder");

    const overview = screen
      .getByText("Overview")
      .closest('[data-slot="command-item"]');

    expect(overview?.hasAttribute("hidden")).toBe(true);

    await user.keyboard("{Enter}");

    expect(push).toHaveBeenCalledWith("/low-stock");
  });

  it("highlights the first command every time it opens, so Enter goes there", async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.keyboard("{Control>}k{/Control}");
    await screen.findByRole("combobox");

    await waitFor(() => {
      expect(isOptionHighlighted("Overview")).toBe(true);
    });

    await user.keyboard("{ArrowDown}");

    await waitFor(() => {
      expect(isOptionHighlighted("Low stock")).toBe(true);
    });

    await user.keyboard("{Escape}{Control>}k{/Control}");

    await waitFor(() => {
      expect(isOptionHighlighted("Overview")).toBe(true);
    });

    await user.keyboard("{Enter}");

    expect(push).toHaveBeenCalledWith("/");
  });

  it("highlights Ask Tally first when it's on, every time it opens", async () => {
    const user = userEvent.setup();
    renderPalette({ drafting: false, suggestions: [] });

    await user.keyboard("{Control>}k{/Control}");
    await screen.findByRole("combobox");

    await waitFor(() => {
      expect(isOptionHighlighted(/Ask Tally/u)).toBe(true);
    });

    await user.keyboard("{ArrowDown}");

    await waitFor(() => {
      expect(isOptionHighlighted("Overview")).toBe(true);
    });

    await user.keyboard("{Escape}{Control>}k{/Control}");

    await waitFor(() => {
      expect(isOptionHighlighted(/Ask Tally/u)).toBe(true);
    });

    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("textbox", { name: "Ask Tally a question" })
    ).toBeTruthy();
  });

  it("highlights the first command when the first group is empty", async () => {
    const user = userEvent.setup();
    render(
      <CommandPalette
        branches={[]}
        groups={[{ commands: [], label: "Recent" }, ...GROUPS]}
        onNavigate={push}
        onSetTheme={setTheme}
        onSignOut={signOut}
        onSwitchScope={switchScope}
        scope="SPX"
        search={search}
        theme="system"
      >
        <PaletteFieldTrigger />
      </CommandPalette>
    );

    await user.keyboard("{Control>}k{/Control}");
    await screen.findByRole("combobox");

    await waitFor(() => {
      expect(isOptionHighlighted("Overview")).toBe(true);
    });
  });

  it("hands the top product the highlight from the first page, on every open", async () => {
    const user = userEvent.setup();
    renderPalette();

    const searchRiceFromTheTop = async () => {
      await user.keyboard("{Control>}k{/Control}");

      const field = await screen.findByRole("combobox");

      await waitFor(() => {
        expect(isOptionHighlighted("Overview")).toBe(true);
      });

      await user.type(field, "rice");

      const rice = await screen.findByRole("option", {
        name: /Jasmine rice/u,
      });

      await waitFor(() => {
        expect(isHighlighted(rice)).toBe(true);
      });
    };

    await searchRiceFromTheTop();
    await user.keyboard("{Escape}");
    // The same search again: last time's results mustn't keep the highlight.
    await searchRiceFromTheTop();
  });

  it("opens from either trigger and runs a create command by click", async () => {
    const user = userEvent.setup();
    renderPalette();

    const [fieldTrigger] = screen.getAllByRole("button", {
      name: /Search or jump to/u,
    });

    await user.click(fieldTrigger ?? document.body);
    await user.click(await screen.findByText("New transfer"));

    expect(push).toHaveBeenCalledWith("/transfers/new");
  });

  it("goes to a page from its shortcut, palette closed", async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.keyboard("{Alt>}{Shift>}l{/Shift}{/Alt}");

    expect(push).toHaveBeenCalledWith("/low-stock");
  });

  it("shows a command's shortcut on its row and the keys in the footer", async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.keyboard("{Control>}k{/Control}");
    await screen.findByRole("combobox");

    const lowStock = screen
      .getByText("Low stock")
      .closest('[data-slot="command-item"]');

    expect(lowStock?.getAttribute("aria-keyshortcuts")).toBe("Alt+Shift+L");
    expect(lowStock?.querySelector("kbd")?.textContent).toContain(
      "Alt+Shift+L"
    );

    const overview = screen
      .getByText("Overview")
      .closest('[data-slot="command-item"]');

    expect(overview?.querySelector("kbd")).toBeNull();

    const footer = paletteFooter();

    for (const label of ["Go to", "Move", "Close"]) {
      expect(within(footer).getByText(label)).toBeTruthy();
    }

    expect(screen.queryByText("Back")).toBeNull();
  });

  it("signs out without navigating", async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "sign");
    await user.keyboard("{Enter}");

    expect(signOut).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });

  it("says when nothing matches", async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "zzzz");

    expect(await screen.findByText("Nothing matches “zzzz”.")).toBeTruthy();
  });

  it("shows products with their stock, and opens one", async () => {
    const user = await openAndType("rice");
    const rice = await screen.findByRole("option", { name: /Jasmine rice/u });

    expect(rice.textContent).toContain("12 on hand");

    await user.click(rice);

    expect(push).toHaveBeenCalledWith("/products/7");
  });

  it("copies the highlighted product's SKU with Ctrl+C, and says so in the footer", async () => {
    const user = await openAndType("rice");

    await screen.findByRole("option", { name: /Jasmine rice/u });

    // Close gives way to the product being copied (Esc still closes).
    await vi.waitFor(() => {
      expect(footerText()).toContain("Copy SKU of Jasmine rice 5 kg");
    });
    expect(footerText()).not.toContain("Close");

    await user.keyboard("{Control>}c{/Control}");

    expect(await navigator.clipboard.readText()).toBe("GR-0001");
    expect(await screen.findByText("Copied GR-0001")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("highlights the top product over Ask Tally, so Ctrl+C copies it", async () => {
    const user = userEvent.setup();
    renderPalette({ drafting: false, suggestions: [] });

    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "rice");

    const rice = await screen.findByRole("option", { name: /Jasmine rice/u });

    await vi.waitFor(() => {
      expect(isHighlighted(rice)).toBe(true);
    });

    expect(screen.getByRole("option", { name: /Ask Tally/u })).toBeTruthy();

    await user.keyboard("{Control>}c{/Control}");

    expect(await navigator.clipboard.readText()).toBe("GR-0001");
  });

  it("leaves Ctrl+C alone when text is selected or a product isn't highlighted", async () => {
    const user = await openAndType("rice");

    await screen.findByRole("option", { name: /Jasmine rice/u });
    await navigator.clipboard.writeText("before");
    await user.keyboard("{Control>}a{/Control}{Control>}c{/Control}");

    expect(await navigator.clipboard.readText()).not.toBe("GR-0001");

    // Down to "See all results", which has no SKU.
    await user.keyboard("{ArrowRight}{ArrowDown}{Control>}c{/Control}");

    expect(await navigator.clipboard.readText()).not.toBe("GR-0001");
    expect(footerText()).toContain("Close");
    expect(footerText()).not.toContain("Copy SKU");

    await user.clear(screen.getByRole("combobox"));
    await user.type(screen.getByRole("combobox"), "zzzz");
    await screen.findByText("Nothing matches “zzzz”.");

    expect(footerText()).not.toContain("Copy SKU");
  });

  it("tells assistive tech that Ctrl+C copies a product row's SKU", async () => {
    await openAndType("rice");
    const rice = await screen.findByRole("option", { name: /Jasmine rice/u });

    expect(rice.getAttribute("aria-keyshortcuts")).toBe("Control+C");
  });

  it("says so when the SKU can't be copied", async () => {
    const user = await openAndType("rice");

    await vi.waitFor(() => {
      expect(footerText()).toContain("Copy SKU of Jasmine rice 5 kg");
    });

    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
      new Error("Clipboard blocked")
    );
    await user.keyboard("{Control>}c{/Control}");

    expect(await screen.findByText("Couldn't copy the SKU")).toBeTruthy();
  });

  it("leaves the highlight on a matching page when results arrive", async () => {
    const user = userEvent.setup();

    const riceForAnything = vi.fn(
      async (_text: string): Promise<PaletteResults> =>
        await Promise.resolve({ documents: [], products: [RICE] })
    );

    renderPalette(null, riceForAnything);
    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "low");

    const rice = await screen.findByRole("option", { name: /Jasmine rice/u });

    expect(
      isHighlighted(screen.getByRole("option", { name: "Low stock" }))
    ).toBe(true);
    expect(isHighlighted(rice)).toBe(false);
  });

  it("still offers and highlights Ask Tally when a search finds nothing", async () => {
    const user = userEvent.setup();
    renderPalette({ drafting: false, suggestions: [] });

    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "zzzz");

    await vi.waitFor(() => {
      expect(search).toHaveBeenCalledWith("zzzz");
    });

    const askRow = await screen.findByRole("option", { name: /Ask Tally/u });

    await vi.waitFor(() => {
      expect(isHighlighted(askRow)).toBe(true);
    });
  });

  it("hides the last search's rows that no longer match while new ones load", async () => {
    const user = userEvent.setup();
    const kettleSearch = Promise.withResolvers<null>();

    const slowKettle = vi.fn(async (text: string): Promise<PaletteResults> => {
      if (text.includes("kettle")) {
        await kettleSearch.promise;
      }

      return { documents: [], products: matchingProducts(text) };
    });

    renderPalette({ drafting: false, suggestions: [] }, slowKettle);
    await user.keyboard("{Control>}k{/Control}");

    const field = await screen.findByRole("combobox");

    await user.type(field, "rice");

    const rice = await screen.findByRole("option", { name: /Jasmine rice/u });

    await vi.waitFor(() => {
      expect(isHighlighted(rice)).toBe(true);
    });

    // Back to the start: Ask Tally leads, then a search for something else.
    await user.clear(field);
    await user.keyboard("{ArrowUp}");
    await user.type(field, "kettle");

    await vi.waitFor(() => {
      expect(slowKettle).toHaveBeenCalledWith("kettle");
    });

    // Rice no longer matches, so it hides rather than take the highlight.
    expect(screen.queryByRole("option", { name: /Jasmine rice/u })).toBeNull();
    expect(footerText()).not.toContain("Jasmine rice");

    kettleSearch.resolve(null);

    await vi.waitFor(() => {
      expect(footerText()).toContain("Copy SKU of Kettle, old model");
    });
  });

  it("tags discontinued products and says when one isn't stocked", async () => {
    await openAndType("kettle");
    const kettle = await screen.findByRole("option", { name: /Kettle/u });

    expect(kettle.textContent).toContain("Discontinued");
    expect(kettle.textContent).toContain("Not stocked");
  });

  it("opens a scanned barcode with Enter", async () => {
    const user = await openAndType("5012345678900");

    await screen.findByRole("option", { name: /Jasmine rice/u });
    await user.keyboard("{Enter}");

    expect(push).toHaveBeenCalledWith("/products/7");
  });

  it("keeps a matching page above products, and links to every result", async () => {
    const user = await openAndType("low");

    await vi.waitFor(() => {
      expect(search).toHaveBeenCalledWith("low");
    });

    const first = screen
      .getAllByRole("option")
      .find((option) => option.hidden === false);

    expect(first).toBe(screen.getByRole("option", { name: "Low stock" }));

    await user.clear(screen.getByRole("combobox"));
    await user.type(screen.getByRole("combobox"), "rice");
    await user.click(
      await screen.findByRole("option", { name: /See all results/u })
    );

    expect(push).toHaveBeenCalledWith("/products?q=rice");
  });

  it("finds a document by number and opens it", async () => {
    const user = await openAndType("po 12");
    const order = await screen.findByRole("option", { name: /PO-SPX-000012/u });

    expect(order.textContent).toContain("Spintex · Draft");

    await user.keyboard("{Enter}");

    expect(push).toHaveBeenCalledWith("/purchase-orders/3");
  });

  it("opens a whole document number with Enter, above matching pages", async () => {
    const user = await openAndType("PO-SPX-000012");

    await screen.findByRole("option", { name: /PO-SPX-000012/u });
    await user.keyboard("{Enter}");

    expect(push).toHaveBeenCalledWith("/purchase-orders/3");
  });

  it("switches branch from the branch page, showing the current one", async () => {
    const user = await openAndType("switch br");

    await user.keyboard("{Enter}");

    const current = await screen.findByRole("option", { name: /^Spintex/u });

    expect(current.hidden).toBe(false);
    expect(current.textContent).toContain("(showing now)");

    await user.type(screen.getByRole("combobox"), "tema");
    await user.keyboard("{Enter}");

    expect(switchScope).toHaveBeenCalledWith("TMA");
    expect(push).not.toHaveBeenCalled();
  });

  it("offers Switch to a branch only once its name is typed", async () => {
    const user = userEvent.setup();
    renderPalette();
    await user.keyboard("{Control>}k{/Control}");

    expect(
      screen.queryByRole("option", { name: "Switch to Kumasi" })
    ).toBeNull();
    expect(
      screen.queryByRole("option", { name: "Switch to Spintex" })
    ).toBeNull();

    await user.type(screen.getByRole("combobox"), "kum");
    await user.click(screen.getByRole("option", { name: "Switch to Kumasi" }));

    expect(switchScope).toHaveBeenCalledWith("KSI");
  });

  it("has no Branch group for someone fixed to their store", async () => {
    const user = userEvent.setup();
    render(
      <CommandPalette
        branches={[]}
        groups={GROUPS}
        onNavigate={push}
        onSetTheme={setTheme}
        onSignOut={signOut}
        onSwitchScope={switchScope}
        scope="SPX"
        search={search}
        theme="system"
      >
        <PaletteFieldTrigger />
      </CommandPalette>
    );
    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "branch");

    expect(screen.queryByRole("option", { name: /Switch branch/u })).toBeNull();
  });

  it("picks a theme from the theme page", async () => {
    const user = await openAndType("dark");

    expect(
      screen.getByRole("option", { name: /^Theme/u }).textContent
    ).toContain("Match this device");

    await user.keyboard("{Enter}");
    await user.type(screen.getByRole("combobox"), "dark");
    await user.keyboard("{Enter}");

    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("collapses the sidebar from the palette", async () => {
    const user = userEvent.setup();

    const toggleSidebar = vi.fn(() => {
      /* the app flips the sidebar */
    });

    render(
      <CommandPalette
        branches={BRANCHES}
        groups={GROUPS}
        onNavigate={push}
        onSetTheme={setTheme}
        onSignOut={signOut}
        onSwitchScope={switchScope}
        scope="SPX"
        search={search}
        sidebar={{ collapsed: false, toggle: toggleSidebar }}
        theme="system"
      >
        <PaletteFieldTrigger />
      </CommandPalette>
    );
    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "sidebar");
    await user.keyboard("{Enter}");

    expect(toggleSidebar).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });

  it("has no sidebar command where there's no sidebar", async () => {
    await openAndType("sidebar");

    expect(screen.queryByRole("option", { name: /sidebar/u })).toBeNull();
  });

  it("doesn't search for a single letter", async () => {
    await openAndType("r");

    expect(search).not.toHaveBeenCalled();
  });

  it("lets an agent find the palette and search it", async () => {
    renderPalette();

    const components = agent
      .snapshot()
      .filter((entry) => entry.offPage !== true);

    for (const entry of components) {
      expect(
        entry.label,
        `${entry.component} ${entry.ref} has no name`
      ).toBeTruthy();
    }

    const command = components.find((entry) => entry.component === "command");
    const dialog = components.find((entry) => entry.component === "dialog");

    expect(command?.label).toBe("Search or jump to");
    expect(dialog?.label).toBe("Search or jump to");

    const result = await agent.act({
      steps: [
        { action: "setOpen", args: [true], ref: dialog?.ref ?? "" },
        { action: "setQuery", args: ["reorder"], ref: command?.ref ?? "" },
        { action: "setValue", args: ["Low stock"], ref: command?.ref ?? "" },
      ],
    });

    expect(result.ok, result.error?.message).toBe(true);
    expect(
      screen
        .getByRole("option", { name: "Low stock" })
        .getAttribute("aria-selected")
    ).toBe("true");
  });

  // ui-sdk 0.1.0-beta.1: Command offers agents setValue, setQuery and setPages, but no way to run the highlighted command.
  it.fails("lets an agent run a command", async () => {
    renderPalette();

    const command = agent
      .snapshot()
      .find((entry) => entry.offPage !== true && entry.component === "command");

    const result = await agent.act({
      steps: [
        { action: "press", args: ["Low stock"], ref: command?.ref ?? "" },
      ],
    });

    expect(result.ok, result.error?.message).toBe(true);
  });
});
