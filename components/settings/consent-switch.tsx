"use client";

import { toast } from "@ui-sdk/react/toast";
import { useId, useOptimistic, useState, useTransition } from "react";
import type { ReactNode } from "react";

import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

interface SwitchResult {
  readonly error: string | null;
}

interface ConsentSwitchOptions {
  /** Where the switch stands on the server. */
  readonly optedIn: boolean;
  /** The server action that turns it on or off. */
  readonly flip: (on: boolean) => Promise<SwitchResult>;
  /** The toast once it's off. */
  readonly offToast: { readonly title: string; readonly description: string };
}

/**
 * A switch that goes on through a consent screen and off in one click. Off
 * shows at once (optimistic) and turns back if the server refuses.
 */
export const useConsentSwitch = ({
  flip,
  offToast,
  optedIn,
}: ConsentSwitchOptions) => {
  const [shown, setShown] = useOptimistic(optedIn);
  const [pending, startTransition] = useTransition();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const turnOff = () => {
    setError(null);
    startTransition(async () => {
      setShown(false);
      const result = await flip(false);
      setError(result.error);

      if (result.error === null) {
        toast.success(offToast.title, { description: offToast.description });
      }
    });
  };

  const onCheckedChange = (next: boolean) => {
    if (next) {
      setError(null);
      setConsent(true);
    } else {
      turnOff();
    }
  };

  return { consent, error, onCheckedChange, pending, setConsent, shown };
};

interface ConsentSwitchRowProps {
  readonly icon: ReactNode;
  /** On and working: the tile and the lamp light up. */
  readonly lit: boolean;
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onCheckedChange: (next: boolean) => void;
  /** Where it stands, read out as it changes. */
  readonly status: ReactNode;
  readonly error: string | null;
}

/** The switch's row: an icon tile, a lamp beside the label, and its status. */
export const ConsentSwitchRow = ({
  checked,
  disabled,
  error,
  hint,
  icon,
  label,
  lit,
  onCheckedChange,
  status,
}: ConsentSwitchRowProps) => {
  const id = useId();
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2">
      <span
        aria-hidden="true"
        className={cn(
          "grid size-10 place-items-center rounded-lg transition-colors duration-150",
          lit ? "bg-brand-soft text-brand" : "bg-surface-2 text-ink-3"
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-medium" id={labelId}>
          <span
            aria-hidden="true"
            className={cn(
              "size-2 shrink-0 rounded-full transition duration-150",
              lit ? "bg-good ring-good/20 ring-3" : "bg-ink-3"
            )}
          />
          {label}
        </p>
        <p className="text-ink-3 text-xs" id={hintId}>
          {hint}
        </p>
      </div>
      <Switch
        aria-describedby={hintId}
        aria-labelledby={labelId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        size="lg"
      />
      <div className="col-start-2 col-end-4">
        <div aria-live="polite">{status}</div>
        {error === null ? null : (
          <p className="text-danger mt-1 text-xs" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};

interface GoodToKnowItem {
  readonly figure: string;
  readonly text: string;
}

/** What a consent screen asks head office to know, in short. */
export const GoodToKnow = ({
  items,
  wideFigures = false,
}: {
  readonly items: readonly GoodToKnowItem[];
  /** Figures that are words ("Confirm") need a wider column than numbers. */
  readonly wideFigures?: boolean;
}) => (
  <div className="mt-4">
    <p className="text-ink-3 mb-1.5 text-xs font-medium">Good to know</p>
    <ul className="border-line border-t border-dashed">
      {items.map((item) => (
        <li
          className={cn(
            "border-line text-ink-2 grid gap-2.5 border-b border-dashed py-1.75 text-sm last:border-0 last:pb-0",
            wideFigures ? "grid-cols-[4rem_1fr]" : "grid-cols-[3rem_1fr]"
          )}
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
);
