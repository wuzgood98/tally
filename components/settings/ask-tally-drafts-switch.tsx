"use client";

import { toast } from "@ui-sdk/react/toast";
import { FilePen } from "lucide-react";

import { switchAskTallyDrafts } from "@/app/(app)/settings/actions";
import {
  ConsentSwitchRow,
  GoodToKnow,
  useConsentSwitch,
} from "@/components/settings/consent-switch";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Frame, FramePanel } from "@/components/ui/frame";
import { ASK_MAX_DRAFTS } from "@/lib/ask/drafts";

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
  const { consent, error, onCheckedChange, pending, setConsent, shown } =
    useConsentSwitch({
      flip: switchAskTallyDrafts,
      offToast: {
        description: "Ask Tally only answers questions now.",
        title: "Drafting turned off",
      },
      optedIn,
    });

  return (
    <Frame className="mt-4">
      <FramePanel>
        <ConsentSwitchRow
          checked={shown}
          // Off stays possible while Ask Tally is off, so nobody is stuck
          // with an opt-in they can't take back.
          disabled={pending || (!askOn && !shown)}
          error={error}
          hint="For managers and head office, where they may make the change. They confirm each one."
          icon={<FilePen className="size-5" />}
          label="Let Ask Tally draft changes"
          lit={shown && askOn}
          onCheckedChange={onCheckedChange}
          status={
            <p className="text-ink-3 text-xs">
              {statusLine({ askOn, optedIn: shown, turnedOn })}
            </p>
          }
        />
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
        <GoodToKnow items={GOOD_TO_KNOW} wideFigures />
      </ConfirmDialog>
    </Frame>
  );
};
