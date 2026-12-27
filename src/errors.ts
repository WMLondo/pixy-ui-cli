/** A failure that the person can act on. Its message says what happened and what to do, and never has a token. */
export class CliError extends Error {
  override name = 'CliError';
}
