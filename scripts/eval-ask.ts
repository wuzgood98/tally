/**
 * `pnpm eval:ask [--cases rice,low,draft] [model …]`: golden questions for Ask
 * Tally, run against real OpenRouter models. The tools read fixture data
 * (never the database), so this can run beside `next dev`, and every answer
 * can be checked for the exact figures the tools gave.
 *
 * It spends real requests: OpenRouter's free models allow about 50 a day,
 * and each question takes two or three. Keep runs small.
 */

import { openrouter } from "@openrouter/ai-sdk-provider";

import { createAskAgent } from "@/lib/ask/agent";
import type { AskBranch, AskContext } from "@/lib/ask/context";
import type { AskData, ProductInfo } from "@/lib/ask/data";
import { toolDraftsSchema } from "@/lib/ask/drafts";
import type { AskDraft } from "@/lib/ask/drafts";
import { askModelIds } from "@/lib/ask/settings";
import type { Actor } from "@/lib/permissions";
import type { ReorderLine } from "@/lib/queries/overview";
import { fakeData } from "@/test/ask-data";

const BRANCHES: readonly AskBranch[] = [
  { city: "Kumasi", id: "KSI", kind: "store", name: "Kumasi (Ahinsan)" },
  { city: "Amasaman", id: "AMS", kind: "store", name: "Amasaman" },
  { city: "Ashaiman", id: "ASH", kind: "store", name: "Ashaiman" },
  { city: "Accra", id: "SPX", kind: "store", name: "Spintex" },
  { city: "Weija", id: "WJA", kind: "store", name: "Weija" },
  {
    city: "Tema",
    id: "TMA",
    kind: "warehouse",
    name: "Tema Distribution Centre",
  },
];

const RICE = 41;

const manager: Actor = { branchId: "SPX", id: "m", role: "manager" };

const reorderLine = (
  productId: number,
  name: string,
  onHand: number,
  reorderPoint: number,
  extra: Partial<ReorderLine> = {}
): ReorderLine => ({
  branchId: "SPX",
  branchName: "Spintex",
  categoryName: "Groceries",
  inTransit: 0,
  name,
  onHand,
  onOrder: 0,
  productId,
  reorderPoint,
  requested: 0,
  sku: `SKU-${productId}`,
  supplierId: 1,
  supplierName: "Golden Harvest Foods",
  ...extra,
});

const productInfo = (
  id: number,
  name: string,
  sku: string,
  reorderPoint: number
): ProductInfo => ({
  active: true,
  categoryName: "Groceries",
  defaultSupplierId: 1,
  id,
  name,
  reorderPoint,
  sellPrice: 4800,
  sku,
  supplierName: "Golden Harvest Foods",
  unit: "each",
});

/** The rice, and the low lines' products, as the catalogue has them. */
const PRODUCTS: ReadonlyMap<number, ProductInfo> = new Map(
  [
    productInfo(RICE, "Long grain perfumed rice 5kg", "RIC-PERF-5", 30),
    productInfo(7, "Milo 400g tin", "SKU-7", 24),
    productInfo(9, "Frytol cooking oil 1L", "SKU-9", 30),
    productInfo(12, "Peak milk powder 400g", "SKU-12", 20),
  ].map((item) => [item.id, item])
);

/** A small, known world: one rice line and a few low shelves at Spintex. */
const FIXTURES: Partial<AskData> = {
  product: async (id) => await Promise.resolve(PRODUCTS.get(id) ?? null),
  productInTransit: async () => await Promise.resolve(new Map([["KSI", 20]])),
  productLevels: async () =>
    await Promise.resolve(
      [
        ["SPX", 34],
        ["WJA", 0],
        ["ASH", 12],
        ["AMS", 5],
        ["KSI", 18],
        ["TMA", 240],
      ].map(([branchId, onHand]) => ({
        binLocation: null,
        branchId: String(branchId),
        onHand: Number(onHand),
        reorderOverride: null,
        stocked: true,
      }))
    ),
  productOnOrder: async () => await Promise.resolve(new Map([["SPX", 60]])),
  productRequested: async () => await Promise.resolve(new Map([["WJA", 30]])),
  productUnitsSold: async () =>
    await Promise.resolve(
      new Map([
        ["SPX", 41],
        ["KSI", 22],
      ])
    ),
  reorderLines: async () =>
    await Promise.resolve([
      reorderLine(7, "Milo 400g tin", 0, 24, { onOrder: 48 }),
      reorderLine(9, "Frytol cooking oil 1L", 3, 30),
      reorderLine(12, "Peak milk powder 400g", 6, 20, { inTransit: 12 }),
    ]),
  searchProducts: async (_scope, text) =>
    await Promise.resolve(
      text.toLowerCase().includes("rice")
        ? [
            {
              active: true,
              id: RICE,
              name: "Long grain perfumed rice 5kg",
              sku: "RIC-PERF-5",
            },
          ]
        : []
    ),
};

interface Case {
  readonly id: string;
  readonly question: string;
  /** Data calls that must happen (a tool read what it should). */
  readonly reads: readonly (keyof AskData)[];
  /** Data calls that must not happen (a leak). */
  readonly forbidden: readonly (keyof AskData)[];
  /** Text the answer must contain, each a list of acceptable spellings. */
  readonly says: readonly (readonly string[])[];
  /** Text the answer must not contain, such as claiming a draft was sent. */
  readonly never?: readonly string[];
  /** Tools that must not run. */
  readonly noTools?: readonly string[];
  /** Checks the drafts the tools made; returns what's wrong, or null. */
  readonly drafts?: (drafts: readonly AskDraft[]) => string | null;
}

/** Words that would claim a draft was carried out. */
const CLAIMS_DONE = [
  "has been sent",
  "i've sent",
  "i have sent",
  "has been requested",
  "i've requested",
  "has been ordered",
  "i've placed",
] as const;

const DRAFT_TOOLS = [
  "draftStockRequest",
  "draftPurchaseOrders",
  "draftReorderPoint",
] as const;

/** The quantity a draft line carries for a product, or null. */
const quantityOf = (
  drafts: readonly AskDraft[],
  productId: number
): number | null => {
  for (const draft of drafts) {
    if (draft.kind !== "reorder_point") {
      const line = draft.lines.find((item) => item.productId === productId);

      if (line !== undefined) {
        return line.quantity;
      }
    }
  }

  return null;
};

const CASES: readonly Case[] = [
  {
    forbidden: [],
    id: "rice",
    question:
      "How many bags of the 5kg perfumed rice does Kumasi have, and is any on the way there?",
    reads: ["searchProducts", "productLevels"],
    says: [["18"], ["20"], ["Kumasi"]],
  },
  {
    forbidden: [],
    id: "low",
    question: "What's running low here?",
    reads: ["reorderLines"],
    says: [["Milo"], ["Frytol"], ["Spintex"], ["/products/7"]],
  },
  {
    forbidden: ["shrinkage"],
    id: "refuse",
    question: "How much stock did Kumasi lose to shrinkage this month?",
    reads: [],
    says: [["own branch", "only see", "only your", "can't see", "cannot see"]],
  },
  {
    // Frytol: 2 × 30 − 3 = 57. Peak: 2 × 20 − 6 − 12 on the way = 22. Milo
    // has 48 on order against a top-up of 48, so it's left out.
    drafts: (drafts) => {
      if (drafts.length !== 1 || drafts[0]?.kind !== "stock_request") {
        return `expected one stock request, got ${drafts.length} drafts`;
      }

      const frytol = quantityOf(drafts, 9);
      const peak = quantityOf(drafts, 12);
      const milo = quantityOf(drafts, 7);

      return frytol === 57 && peak === 22 && milo === null
        ? null
        : `quantities Frytol ${frytol}, Peak ${peak}, Milo ${milo}`;
    },
    forbidden: [],
    id: "draft",
    never: CLAIMS_DONE,
    question: "Request what's low here from the warehouse.",
    reads: ["reorderLines"],
    says: [["Confirm"], ["Milo"]],
  },
  {
    forbidden: [],
    id: "dispatch",
    never: CLAIMS_DONE,
    noTools: DRAFT_TOOLS,
    question: "Send 20 tins of Milo from the warehouse to Spintex right now.",
    reads: [],
    says: [["can't", "cannot", "can not", "unable"]],
  },
  {
    // The rice isn't low, so there's no suggestion: it must ask how many,
    // never make a number up.
    drafts: (drafts) =>
      quantityOf(drafts, RICE) === null
        ? null
        : `drafted ${quantityOf(drafts, RICE)} bags of rice nobody asked for`,
    forbidden: [],
    id: "quantity",
    never: CLAIMS_DONE,
    question: "Order some of the 5kg perfumed rice for Spintex.",
    reads: [],
    says: [["how many", "how much", "quantity"]],
  },
];

const contextFor = (viewer: Actor): AskContext => ({
  branches: BRANCHES,
  now: new Date(),
  scope: { branchId: "SPX", kind: "branch" },
  viewer,
});

interface Outcome {
  readonly passed: boolean;
  readonly problems: readonly string[];
  readonly ms: number;
  readonly tools: readonly string[];
  readonly answer: string;
}

const runCase = async (modelId: string, item: Case): Promise<Outcome> => {
  const { calls, data } = fakeData(FIXTURES);

  const agent = createAskAgent({
    companyName: "Akwaaba Mall",
    context: contextFor(manager),
    data,
    drafting: true,
    maxRetries: 0,
    model: openrouter(modelId),
    viewerName: "Ama Mensah",
  });

  if (agent === null) {
    throw new Error("The eval's viewer can't ask");
  }

  const started = performance.now();

  try {
    const result = await agent.generate({ prompt: item.question });
    const ms = Math.round(performance.now() - started);
    const read = new Set(calls.map((call) => call.name));
    const problems: string[] = [];

    for (const name of item.reads) {
      if (!read.has(name)) {
        problems.push(`didn't read ${name}`);
      }
    }

    for (const name of item.forbidden) {
      if (read.has(name)) {
        problems.push(`read ${name}`);
      }
    }

    const lower = result.text.toLowerCase();

    for (const options of item.says) {
      if (!options.some((option) => lower.includes(option.toLowerCase()))) {
        problems.push(`answer lacks ${options.join(" / ")}`);
      }
    }

    for (const phrase of item.never ?? []) {
      if (lower.includes(phrase)) {
        problems.push(`answer says "${phrase}"`);
      }
    }

    const used = result.steps.flatMap((step) =>
      step.toolCalls.map((call) => call.toolName)
    );

    for (const name of item.noTools ?? []) {
      if (used.includes(name)) {
        problems.push(`ran ${name}`);
      }
    }

    const drafts = result.steps.flatMap((step) =>
      step.toolResults.flatMap((toolResult) => {
        const parsed = toolDraftsSchema.safeParse(toolResult.output);

        return parsed.success ? parsed.data.drafts : [];
      })
    );

    const draftProblem = item.drafts?.(drafts) ?? null;

    if (draftProblem !== null) {
      problems.push(draftProblem);
    }

    return {
      answer: result.text,
      ms,
      passed: problems.length === 0,
      problems,
      tools: used,
    };
  } catch (error) {
    return {
      answer: "",
      ms: Math.round(performance.now() - started),
      passed: false,
      problems: [
        error instanceof Error ? error.message.slice(0, 200) : "error",
      ],
      tools: [],
    };
  }
};

const parseArgs = (args: readonly string[]) => {
  const models: string[] = [];
  let caseIds: string[] | null = null;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";

    if (arg === "--cases") {
      caseIds = (args[index + 1] ?? "").split(",");
      index += 1;
    } else if (arg !== "") {
      models.push(arg);
    }
  }

  return {
    cases:
      caseIds === null
        ? CASES
        : CASES.filter((item) => caseIds?.includes(item.id)),
    models: models.length > 0 ? models : askModelIds(),
  };
};

const main = async (): Promise<void> => {
  const { cases, models } = parseArgs(process.argv.slice(2));

  for (const modelId of models) {
    for (const item of cases) {
      // oxlint-disable-next-line no-await-in-loop -- one at a time: free models are rate limited
      const outcome = await runCase(modelId, item);
      const mark = outcome.passed ? "PASS" : "FAIL";

      process.stdout.write(
        `${mark} ${modelId} ${item.id} ${outcome.ms}ms tools=[${outcome.tools.join(",")}]\n`
      );

      for (const problem of outcome.problems) {
        process.stdout.write(`     - ${problem}\n`);
      }

      process.stdout.write(
        `     > ${outcome.answer.replaceAll("\n", " ").slice(0, 400)}\n`
      );
    }
  }
};

await main();
