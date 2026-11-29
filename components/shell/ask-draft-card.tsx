"use client";

import { Check, Gauge, Inbox, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { PendingLabel } from "@/components/ui/spinner";
import { draftEditHref } from "@/lib/ask/drafts";
import type { AskDraft, AskDraftLine, ConfirmDraft } from "@/lib/ask/drafts";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Lines a card lists before "and N more"; the form shows them all. */
const SHOWN_LINES = 5;

type Phase =
  | { readonly kind: "open"; readonly error: string | null }
  | { readonly kind: "confirming" }
  | { readonly kind: "done"; readonly label: string; readonly href: string }
  | { readonly kind: "discarded" };

const KIND_WORDS: Record<AskDraft["kind"], string> = {
  purchase_order: "purchase order",
  reorder_point: "reorder point",
  stock_request: "stock request",
};

const DONE_WORDS: Record<AskDraft["kind"], string> = {
  purchase_order: "Drafted",
  reorder_point: "Changed",
  stock_request: "Requested",
};

const ICON = "text-ink-3 size-4 shrink-0";

const KIND_ICONS: Record<AskDraft["kind"], ReactNode> = {
  purchase_order: <ShoppingCart aria-hidden="true" className={ICON} />,
  reorder_point: <Gauge aria-hidden="true" className={ICON} />,
  stock_request: <Inbox aria-hidden="true" className={ICON} />,
};

/** What the card is about, in one line under its title. */
const subtitle = (draft: AskDraft): string => {
  switch (draft.kind) {
    case "stock_request": {
      return `${draft.branchName} asks ${draft.warehouseName}`;
    }

    case "purchase_order": {
      return `${draft.branchName} from ${draft.supplierName} · a draft until head office approves it`;
    }

    case "reorder_point": {
      return draft.branchName;
    }

    default: {
      const unknown: never = draft;

      return String(unknown);
    }
  }
};

const Lines = ({ lines }: { readonly lines: readonly AskDraftLine[] }) => {
  const more = lines.length - SHOWN_LINES;

  return (
    <ul className="divide-line divide-y text-sm">
      {lines.slice(0, SHOWN_LINES).map((line) => (
        <li className="flex items-baseline gap-3 py-1.5" key={line.productId}>
          <span className="text-ink min-w-0 grow truncate">{line.name}</span>
          <span className="text-ink-3 figures shrink-0 text-xs">
            {line.sku}
          </span>
          <span className="text-ink figures w-14 shrink-0 text-end tabular-nums">
            {formatCount(line.quantity)}
          </span>
        </li>
      ))}
      {more > 0 ? (
        <li className="text-ink-3 py-1.5 text-xs">
          and {formatCount(more)} more {more === 1 ? "line" : "lines"}
        </li>
      ) : null}
    </ul>
  );
};

const Body = ({ draft }: { readonly draft: AskDraft }) =>
  draft.kind === "reorder_point" ? (
    <p className="flex items-baseline gap-3 text-sm">
      <span className="text-ink min-w-0 grow truncate">
        {draft.productName}
      </span>
      <span className="figures text-ink shrink-0 tabular-nums">
        <span className="text-ink-3">{formatCount(draft.from)}</span>
        <span aria-hidden="true" className="text-ink-3 px-1.5">
          →
        </span>
        <span className="sr-only">to</span>
        {formatCount(draft.to)}
      </span>
    </p>
  ) : (
    <Lines lines={draft.lines} />
  );

export interface AskDraftCardProps {
  readonly draft: AskDraft;
  /** Runs Confirm on the server (`confirmAskDraft`). */
  readonly onConfirm: ConfirmDraft;
  /** A link on the card was followed: close the palette. */
  readonly onFollow: () => void;
}

/**
 * An Ask Tally draft: what it would do, and Confirm, Edit in form or
 * Discard. Nothing changes until Confirm, which runs the same checks as the
 * form; afterwards the card names the record it made.
 */
export const AskDraftCard = ({
  draft,
  onConfirm,
  onFollow,
}: AskDraftCardProps) => {
  const [phase, setPhase] = useState<Phase>({ error: null, kind: "open" });
  const words = KIND_WORDS[draft.kind];

  if (phase.kind === "discarded") {
    return (
      <p className="text-ink-3 text-sm">
        Discarded the draft {words}. Nothing was changed.
      </p>
    );
  }

  if (phase.kind === "done") {
    return (
      <p className="text-ink-2 flex items-center gap-2 text-sm">
        <Check aria-hidden="true" className="text-brand size-4 shrink-0" />
        <span>
          {DONE_WORDS[draft.kind]}:{" "}
          <Link
            className="text-brand font-medium underline-offset-4 hover:underline"
            href={phase.href}
            onClick={onFollow}
          >
            {phase.label}
          </Link>
        </span>
      </p>
    );
  }

  const confirming = phase.kind === "confirming";

  const confirm = async (): Promise<void> => {
    setPhase({ kind: "confirming" });

    const outcome = await onConfirm(draft);

    setPhase(
      outcome.ok
        ? { href: outcome.href, kind: "done", label: outcome.label }
        : { error: outcome.error, kind: "open" }
    );
  };

  return (
    <section
      aria-label={`Draft ${words}`}
      className="border-line bg-surface draft-in rounded-xl border"
    >
      <header className="flex items-start gap-2.5 px-3.5 pt-3">
        {KIND_ICONS[draft.kind]}
        <div className="min-w-0">
          <h3 className="text-ink text-sm font-medium first-letter:uppercase">
            Draft {words}
          </h3>
          <p className="text-ink-3 text-xs">{subtitle(draft)}</p>
        </div>
      </header>
      <div className="px-3.5 py-2">
        <Body draft={draft} />
      </div>
      {phase.kind === "open" && phase.error !== null ? (
        <p className="text-destructive px-3.5 pb-2 text-sm" role="alert">
          {phase.error}
        </p>
      ) : null}
      <footer className="border-line flex flex-wrap items-center gap-2 border-t px-3.5 py-2.5">
        {/* Pending while it runs: the button ignores a second press. */}
        <Button onClick={confirm} pendingAnnouncement="Confirming" size="md">
          <PendingLabel label="Confirming…" pending={confirming}>
            Confirm
          </PendingLabel>
        </Button>
        <Link
          aria-disabled={confirming}
          className={cn(
            buttonVariants({ size: "md", variant: "outline" }),
            confirming && "pointer-events-none opacity-50"
          )}
          href={draftEditHref(draft)}
          onClick={onFollow}
          tabIndex={confirming ? -1 : undefined}
        >
          Edit in form
        </Link>
        <Button
          className="ms-auto"
          disabled={confirming}
          onClick={() => {
            setPhase({ kind: "discarded" });
          }}
          size="md"
          variant="ghost"
        >
          Discard
        </Button>
      </footer>
    </section>
  );
};
