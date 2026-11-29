"use client";

import { toast } from "@ui-sdk/react/toast";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { confirmAskDraft } from "@/app/(app)/ask-actions";
import { findPaletteResults } from "@/app/(app)/palette-action";
import { setScope } from "@/app/(app)/scope-action";
import { CommandPalette } from "@/components/shell/command-palette";
import type { AskSettings } from "@/components/shell/command-palette";
import { useIsDesktop, useSidebar } from "@/components/shell/sidebar";
import { useSignOut } from "@/components/shell/sign-out-guard";
import { useHydrated } from "@/components/ui/use-hydrated";
import type { PaletteGroup } from "@/lib/palette";
import type { PaletteBranch } from "@/lib/palette-branches";
import { parseTheme } from "@/lib/theme";

interface CommandPaletteProviderProps {
  readonly groups: readonly PaletteGroup[];
  readonly children: ReactNode;
  readonly branches: readonly PaletteBranch[];
  readonly scope: string;
  readonly ask: AskSettings | null;
}

/** The palette wired to the app: Next's router and the guarded sign-out. */
export const CommandPaletteProvider = ({
  groups,
  children,
  branches,
  scope,
  ask,
}: CommandPaletteProviderProps) => {
  const router = useRouter();
  const sidebar = useSidebar();
  const { theme, setTheme } = useTheme();
  // next-themes only knows the choice in the browser: until hydration, the
  // palette shows the default, as the server did, or its icons won't match.
  const hydrated = useHydrated();

  const desktop = useIsDesktop();
  const signOutSafely = useSignOut();

  return (
    <CommandPalette
      ask={ask}
      branches={branches}
      groups={groups}
      onConfirmDraft={confirmAskDraft}
      onNavigate={(href) => {
        router.push(href);
      }}
      onSetTheme={(next) => {
        setTheme(next);
      }}
      onSignOut={signOutSafely}
      onSwitchScope={async (next) => {
        const formData = new FormData();
        formData.set("scope", next);
        await setScope(formData);

        // The palette closes, so say where they are now.
        const name =
          next === "all"
            ? "All branches"
            : branches.find((item) => item.id === next)?.name;

        if (name !== undefined) {
          toast.success(`Showing ${name}`, { id: "scope" });
        }
      }}
      scope={scope}
      sidebar={desktop ? sidebar : undefined}
      theme={parseTheme(hydrated ? theme : undefined)}
      search={findPaletteResults}
    >
      {children}
    </CommandPalette>
  );
};
