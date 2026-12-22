/** Something wrong in the data, with the address of where it is, written so that a person or an AI can fix it. */
export interface Problem {
  /** Address such as "approval/flow.steps.2.title". */
  target: string;
  message: string;
}

/** Thrown when the input itself is invalid: a brand, a card, a template or an edit request. */
export class InputError extends Error {
  override readonly name = 'InputError';
  constructor(
    message: string,
    readonly problems: readonly Problem[] = [],
  ) {
    super(
      problems.length ? `${message}: ${problems.map((p) => `${p.target} ${p.message}`).join('; ')}` : message,
    );
  }
}

/** Turns the issues of a Zod schema into an InputError with readable addresses. */
export function schemaError(
  subject: string,
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): InputError {
  return new InputError(
    subject,
    issues.map((issue) => ({ target: issue.path.map(String).join('.') || '(root)', message: issue.message })),
  );
}
