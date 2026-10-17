import { apiMutate } from "./apiCache";

export interface VersionContext {
  version: number;
  revision: number;
  is_approved: boolean;
  write_token: string;
}

export class VersionConflictError extends Error {}

export function requireVersion(context: VersionContext | undefined | null): VersionContext {
  if (!context?.write_token) {
    throw new VersionConflictError("Reload this page to load the current editing version.");
  }
  return context;
}

// Use only the token belonging to the displayed snapshot. Never retry with a
// newly fetched token: doing so would silently overwrite another editor's work.
export async function versionMutate(
  url: string,
  context: VersionContext | undefined | null,
  init: RequestInit,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("If-Match", requireVersion(context).write_token);
  let response: Response;
  try {
    response = await apiMutate(url, { ...init, headers });
  } catch {
    throw new VersionConflictError("The save result could not be confirmed. Check the latest version before trying again.");
  }
  if (!response.ok) {
    const body = await response.clone().json().catch(() => ({}));
    if (response.status === 428 || ["VERSION_CHANGED", "VERSION_REQUIRED", "PENDING_EXISTS"].includes(body.code)) {
      throw new VersionConflictError("The version changed. Reload and review the latest version before trying again.");
    }
    if (response.status >= 500) {
      throw new VersionConflictError("The save result could not be confirmed. Check the latest version before trying again.");
    }
  } else {
    // A lost or malformed success body must not invite a duplicate submission.
    const body = await response.clone().json().catch(() => null);
    if (!body?.version_context?.write_token && !body?.world?.version_context?.write_token) {
      throw new VersionConflictError("The save result could not be confirmed. Check the latest version before trying again.");
    }
  }
  return response;
}

export function versionSuffix(context: VersionContext): string {
  return context.is_approved ? "" : "?version=pending";
}
