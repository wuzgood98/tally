import "server-only";
import { isAskTallyDraftsOn, isAskTallyOn } from "@/lib/ask/settings";
import { getCompanySettings } from "@/lib/queries/company";

/** Ask Tally is on: a key on the server and the company's opt-in. */
export const askTallyOn = async (): Promise<boolean> => {
  const settings = await getCompanySettings();

  return isAskTallyOn(settings.askTally.on);
};

/** Ask Tally may draft changes: it's on, and drafting was opted into too. */
export const askTallyDraftsOn = async (): Promise<boolean> => {
  const settings = await getCompanySettings();

  return isAskTallyDraftsOn(settings.askTally.on, settings.askTallyDrafts.on);
};
