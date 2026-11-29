"use client";

import { toast } from "@ui-sdk/react/toast";
import { FilePen } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import { switchAskTallyDrafts } from "@/app/(app)/settings/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Frame, FramePanel } from "@/components/ui/frame";
import { Switch } from "@/components/ui/switch";
import { ASK_MAX_DRAFTS } from "@/lib/ask/drafts";
import { cn } from "@/lib/utils";

interface AskTallyDraftsSwitchProps {
  /** Ask Tally itself is on and can run: drafting needs it. */
  readonly askOn: boolean;
  /** Head office's opt-in to drafting, whatever Ask Tally's switch says. */
  readonly optedIn: boolean;
  /** "Efua Asante on 29 Nov 2026", once someone has turned it on. */
  readonly turnedOn: string | null;
}

/** What the consent screen asks head office to know, in short. */
const GOOD_TO_KNOW = [
  {
    figure: "Drafts",
    text: "Stock requests, purchase orders and reorder points, nothing else.",
  },
  {
    figure: "Confirm",
    text: "Nothing changes until the person presses Confirm, with the same checks as the form.",
  },
  {
    figure: "Read",
    text: "Free models make mistakes: everyone should read a draft before confirming it.",
  },
  {
    figure: "Marked",
    text: "Requests and orders made this way say “via Ask Tally” beside their author.",
  },
] as const;

const statusLine = ({
  askOn,
  optedIn,
  turnedOn,
}: AskTallyDraftsSwitchProps): string => {
  if (!askOn) {
    return optedIn
      ? "On, waiting for Ask Tally: drafting comes back when it does."
      : "Turn on Ask Tally first: drafting is part of it.";
  }

  if (!optedIn) {
    return "Off. Ask Tally only answers questions.";
  }

  return turnedOn === null ? "On." : `Turned on by ${turnedOn}.`;
};

/**
 * Whether Ask Tally may draft changes (head office). Turning it on goes
 * through its own consent screen; off is one click, and stops Confirm on
 * cards already open too.
 */
export const AskTallyDraftsSwitch = ({
  askOn,
  optedIn,
  turnedOn,
}: AskTallyDraftsSwitchProps) => {
  const [shown, setShown] = useOptimistic(optedIn);
  const [pending, startTransition] = useTransition();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const turnOff = () => {
    setError(null);
    startTransition(async () => {
      setShown(false);
      const result = await switchAskTallyDrafts(false);
      setError(result.error);

      if (result.error === null) {
        toast.success("Drafting turned off", {
          description: "Ask Tally only answers questions now.",
        });
      }
    });
  };

  const lit = shown && askOn;

  return (
    <Frame className="mt-4">
      <FramePanel>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2">
          <span
            aria-hidden="true"
            className={cn(
              "grid size-10 place-items-center rounded-lg transition-colors duration-150",
              lit ? "bg-brand-soft text-brand" : "bg-surface-2 text-ink-3"
            )}
          >
            <FilePen className="size-5" />
          </span>
          <div className="min-w-0">
            <p
              className="flex items-center gap-2 font-medium"
              id="ask-drafts-switch-label"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full transition duration-150",
                  lit ? "bg-good ring-good/20 ring-3" : "bg-ink-3"
                )}
              />
              Let Ask Tally draft changes
            </p>
            <p className="text-ink-3 text-xs" id="ask-drafts-switch-hint">
              For managers and head office, where they may make the change. They
              confirm each one.
            </p>
          </div>
          <Switch
            aria-describedby="ask-drafts-switch-hint"
            aria-labelledby="ask-drafts-switch-label"
            checked={shown}
            // Off stays possible while Ask Tally is off, so nobody is stuck
            // with an opt-in they can't take back.
            disabled={pending || (!askOn && !shown)}
            onCheckedChange={(next) => {
              if (next) {
                setError(null);
                setConsent(true);
              } else {
                turnOff();
              }
            }}
            size="lg"
          />
          <div className="col-start-2 col-end-4">
            <p aria-live="polite" className="text-ink-3 text-xs">
              {statusLine({ askOn, optedIn: shown, turnedOn })}
            </p>
            {error === null ? null : (
              <p className="text-danger mt-1 text-xs" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      </FramePanel>

      <ConfirmDialog
        confirmLabel="Let Ask Tally draft"
        description={`Ask Tally will offer to draft stock requests, purchase orders and reorder points, at most ${ASK_MAX_DRAFTS} per answer, for the people allowed to make them. It never makes a change itself: each draft is a card, and only the person's Confirm makes it.`}
        onConfirm={async () => {
          const result = await switchAskTallyDrafts(true);

          if (result.error === null) {
            toast.success("Ask Tally can draft changes", {
              description: "Managers and head office confirm each one.",
            });
          }

          return result;
        }}
        onOpenChange={setConsent}
        open={consent}
        pendingLabel="Turning on…"
        title="Let Ask Tally draft changes?"
      >
        <div className="mt-4">
          <p className="text-ink-3 mb-1.5 text-xs font-medium">Good to know</p>
          <ul className="border-line border-t border-dashed">
            {GOOD_TO_KNOW.map((item) => (
              <li
                className="border-line text-ink-2 grid grid-cols-[4rem_1fr] gap-2.5 border-b border-dashed py-1.75 text-sm last:border-0 last:pb-0"
                key={item.figure}
              >
                <b className="figures text-ink text-xs leading-5 font-medium">
                  {item.figure}
                </b>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </ConfirmDialog>
    </Frame>
  );
};
