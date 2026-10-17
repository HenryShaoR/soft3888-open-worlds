import { requireVersion, versionMutate, type VersionContext } from "./versioning";
import type { ApiWorldDetails } from "../Pages/viewWorld";

export class VersionValidationError extends Error {
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

// A release/notes change and an entity edit are separate backend transactions.
// Report the first commit before the second request so a failed entry save can
// be retried without accidentally creating another release.
export async function saveEntityEdit({
  worldUrl, entityUrl, context, worldPatch, entityRequest, onWorldSaved,
}: {
  worldUrl: string;
  entityUrl: string;
  context: VersionContext;
  worldPatch?: { version_name?: string; notes: string };
  entityRequest: RequestInit;
  onWorldSaved: (world: Partial<ApiWorldDetails> & { notes?: string }) => void;
}): Promise<Response> {
  let nextContext = context;
  if (worldPatch) {
    const response = await versionMutate(worldUrl, context, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(worldPatch),
    });
    const body = await response.json();
    if (!response.ok) throw new VersionValidationError(body.error || "Could not save version details.", body.field ?? (body.code === "NAME_EXISTS" ? "version_name" : undefined));
    nextContext = requireVersion(body.world?.version_context);
    onWorldSaved(body.world);
  }
  return versionMutate(entityUrl, nextContext, entityRequest);
}
