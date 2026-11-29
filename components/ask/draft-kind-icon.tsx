import { Gauge, Inbox, ShoppingCart } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { AskDraftKind } from "@/lib/ask/drafts";

/** Each kind of draft as the icon its page has in the nav. */
const ICONS = {
  purchase_order: ShoppingCart,
  reorder_point: Gauge,
  stock_request: Inbox,
} as const satisfies Record<AskDraftKind, LucideIcon>;

export const DraftKindIcon = ({
  className,
  kind,
}: {
  readonly className: string;
  readonly kind: AskDraftKind;
}) => {
  const Icon = ICONS[kind];

  return <Icon aria-hidden="true" className={className} />;
};
