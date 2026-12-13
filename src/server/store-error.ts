export class StoreError extends Error {
  constructor(
    message: string,
    public status = 400,
    /** Machine-readable reason, e.g. "PIN_REQUIRED" (the admin asks for the manager PIN and retries) */
    public code?: string,
  ) {
    super(message);
  }
}

export const pinRequired = (what: string) => new StoreError(`Manager PIN required to ${what}.`, 401, 'PIN_REQUIRED');
