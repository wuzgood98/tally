import type { RecordSource } from "@/lib/db/schema";

/**
 * Set by the server, never parsed from a form: whether a document came from
 * its own form or from an Ask Tally draft a person confirmed.
 */
export interface RecordOptions {
  readonly source?: RecordSource;
}
