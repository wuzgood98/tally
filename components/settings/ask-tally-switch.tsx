"use client";

import { toast } from "@ui-sdk/react/toast";
import { LockKeyhole, Sparkles, TriangleAlert } from "lucide-react";

import { switchAskTally } from "@/app/(app)/settings/actions";
import {
  ConsentSwitchRow,
  GoodToKnow,
  useConsentSwitch,
} from "@/components/settings/consent-switch";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Frame, FramePanel } from "@/components/ui/frame";
import type { AskTallyState } from "@/lib/ask/settings";

interface AskTallySwitchProps {
  readonly state: AskTallyState;
  /** "Efua Asante on 15 Nov 2026", once someone has turned it on. */
  readonly turnedOn: string | null;
  readonly hourlyLimit: number;
  /** Ask Tally may draft changes (`isAskTallyDraftsOn`). */
  readonly drafting?: boolean;
}

/** What the consent screen asks head office to know, in short. */
const goodToKnow = (hourlyLimit: number) =>
  [
    { figure: String(hourlyLimit), text: "questions per person, per hour." },
    {
      figure: "~50",
      text: "requests a day on free models; each question uses 2–3.",
    },
    {
      figure: "Paid",
      text: "For real company data, choose a paid model whose terms you accept (ASK_TALLY_MODEL).",
    },
    { figure: "Never", text: "Cashiers never get Ask Tally." },
  ] as const;

const Status = ({
  state,
  turnedOn,
}: Pick<AskTallySwitchProps, "state" | "turnedOn">) => {
  if (state === "no_key") {
    return (
      <p className="text-ink-3 flex items-start gap-1.5 text-xs">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Needs <code className="font-mono">OPENROUTER_API_KEY</code> on the
          server.
        </span>
      </p>
    );
  }

  if (state === "on_no_key") {
    return (
      <p className="bg-warn-soft text-warn flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-xs">
        <TriangleAlert
          aria-hidden="true"
          className="mt-0.5 size-3.5 shrink-0"
        />
        <span>
          Turned on, but the server has no{" "}
          <code className="font-mono">OPENROUTER_API_KEY</code>. Ask Tally is
          hidden until it&apos;s set.
        </span>
      </p>
    );
  }

  if (state === "on") {
    return (
      <p className="text-ink-3 text-xs">
        {turnedOn === null ? "On." : `Turned on by ${turnedOn}.`}
      </p>
    );
  }

  return (
    <p className="text-ink-3 text-xs">
      Off. Nobody sees Ask Tally in the palette.
    </p>
  );
};

/**
 * Ask Tally's company-wide switch (head office). Turning it on goes through
 * the consent screen; turning it off takes nothing away, so it's one click.
 */
export const AskTallySwitch = ({
  drafting = false,
  state,
  turnedOn,
  hourlyLimit,
}: AskTallySwitchProps) => {
  const optedIn = state === "on" || state === "on_no_key";

  const { consent, error, onCheckedChange, pending, setConsent, shown } =
    useConsentSwitch({
      flip: switchAskTally,
      offToast: {
        description: "It's gone from everyone's palette.",
        title: "Ask Tally turned off",
      },
      optedIn,
    });

  return (
    <Frame>
      <FramePanel>
        <ConsentSwitchRow
          checked={shown}
          disabled={state === "no_key" || pending}
          error={error}
          hint="Sends each question, with the figures needed to answer it, to OpenRouter."
          icon={<Sparkles className="size-5" />}
          label="Ask Tally for everyone but cashiers"
          lit={shown && state !== "on_no_key"}
          onCheckedChange={onCheckedChange}
          status={<Status state={state} turnedOn={turnedOn} />}
        />
      </FramePanel>
      <FramePanel>
        <dl className="grid gap-3 sm:grid-cols-3 sm:gap-0">
          {[
            { label: "questions per person", value: `${hourlyLimit} / hour` },
            drafting
              ? {
                  label: "nothing changes until someone confirms",
                  value: "Drafts only",
                }
              : { label: "never changes stock", value: "Reads only" },
            { label: "each person sees only what they may", value: "By role" },
          ].map((fact) => (
            <div
              className="sm:border-line sm:border-l sm:border-dashed sm:px-3.5 sm:first:border-0 sm:first:ps-0"
              key={fact.value}
            >
              <dt className="sr-only">{fact.label}</dt>
              <dd className="figures text-md font-medium tracking-tight">
                {fact.value}
              </dd>
              <dd className="text-ink-3 text-xs">{fact.label}</dd>
            </div>
          ))}
        </dl>
      </FramePanel>

      <ConfirmDialog
        confirmLabel="Turn on Ask Tally"
        description="Each question sends product names, stock figures, costs, branch and staff names to OpenRouter and the AI model's host. Free models' hosts may keep or train on what they receive. Ask Tally only reads, never changes stock, and shows each person only what they're allowed to see."
        onConfirm={async () => {
          const result = await switchAskTally(true);

          if (result.error === null) {
            toast.success("Ask Tally is on", {
              description:
                "It's in the command palette for everyone but cashiers.",
            });
          }

          return result;
        }}
        onOpenChange={setConsent}
        open={consent}
        pendingLabel="Turning on…"
        title="Turn on Ask Tally?"
      >
        <GoodToKnow items={goodToKnow(hourlyLimit)} />
      </ConfirmDialog>
    </Frame>
  );
};
