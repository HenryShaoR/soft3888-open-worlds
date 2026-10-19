import { requireVersion, versionMutate, VersionConflictError, type VersionContext } from "./versioning";

/** Chain only tokens returned by our own saves, including an Accept all batch. */
export function createAIWriteSession() {
  const savedContexts = new Map<string, VersionContext>();
  let saving = false;
  let conflict: VersionConflictError | undefined;

  return async (url: string, snapshot: VersionContext | null | undefined, init: RequestInit): Promise<Response> => {
    if (conflict) throw conflict;
    if (saving) throw new Error("Wait for the current AI change to finish saving.");
    let context = requireVersion(snapshot);
    while (savedContexts.has(context.write_token)) {
      context = savedContexts.get(context.write_token)!;
    }
    saving = true;
    try {
      const response = await versionMutate(url, context, init);
      if (response.ok) {
        const body = await response.clone().json();
        const next = requireVersion(body.version_context ?? body.world?.version_context);
        if (next.write_token !== context.write_token) savedContexts.set(context.write_token, next);
      }
      return response;
    } catch (error) {
      // An explicit page reload starts a new session. Never fetch a fresh token
      // and retry a stale or possibly already committed AI change.
      if (error instanceof VersionConflictError) conflict = error;
      throw error;
    } finally {
      saving = false;
    }
  };
}
