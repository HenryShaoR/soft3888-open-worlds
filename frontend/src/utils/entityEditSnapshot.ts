import { apiGet } from "./apiCache";
import { requireVersion, VersionConflictError, type VersionContext } from "./versioning";
import { fetchWorldEntities, type ApiEntity, type ApiEntityRelation } from "../Components/World/entityConstants";
import type { ApiWorldDetails } from "../Pages/viewWorld";

export async function loadEntityEditSnapshot(apiUrl: string, worldId: string, entityId: string | undefined, signal: AbortSignal) {
  const root = `${apiUrl}/worlds/${worldId}`;
  const { world } = await apiGet<{ world: ApiWorldDetails }>(`${root}?for_edit=true`, { signal });
  if (!world.can_edit) throw new Error("You do not have permission to edit this world.");
  const context = requireVersion(world.version_context);
  const query = `?version=${context.version}`;
  const [entities, detail, relationships] = await Promise.all([
    fetchWorldEntities(apiUrl, worldId, signal, String(context.version)),
    entityId ? apiGet<{ entity: ApiEntity; version_context: VersionContext }>(`${root}/entities/${entityId}${query}`, { signal }) : null,
    entityId ? apiGet<{ relations: ApiEntityRelation[] }>(`${root}/entities/${entityId}/relations${query}`, { signal }) : null,
  ]);
  // Pagination and relationship reads span requests. Check the revision again
  // before allowing this assembled snapshot to become an editable form.
  const latest = await apiGet<{ world: ApiWorldDetails }>(`${root}?for_edit=true`, { signal });
  if (requireVersion(latest.world.version_context).write_token !== context.write_token ||
      (detail && requireVersion(detail.version_context).write_token !== context.write_token)) {
    throw new VersionConflictError("The world changed while loading. Reload the editor to get a consistent version.");
  }
  return { world, entities, entity: detail?.entity, relations: relationships?.relations ?? [] };
}
