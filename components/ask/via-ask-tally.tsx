import { Sparkles } from "lucide-react";

/**
 * Marks a document drafted by Ask Tally and confirmed by the person named
 * beside it, who is still its author.
 */
export const ViaAskTally = () => (
  <span className="text-ink-3 inline-flex items-center gap-1 text-xs font-normal">
    <Sparkles aria-hidden="true" className="size-3" />
    via Ask Tally
  </span>
);
