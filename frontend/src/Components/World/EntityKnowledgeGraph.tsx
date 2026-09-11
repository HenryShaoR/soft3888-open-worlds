import { KnowledgeGraph } from "./KnowledgeGraph";
import type { ApiEntity, ApiEntityRelation } from "./entityConstants";

export interface EntityKnowledgeGraphProps {
  worldId: string;
  entity: ApiEntity;
  relations: ApiEntityRelation[];
  versionQuery?: string | null;
  currentVersionLabel?: string;
  isLoadingRelations?: boolean;
  relationsError?: string | null;
}

export function EntityKnowledgeGraph({
  worldId,
  entity,
  relations,
  versionQuery,
  isLoadingRelations,
  relationsError,
}: EntityKnowledgeGraphProps) {
  return (
    <KnowledgeGraph
      worldId={worldId}
      focusEntity={entity}
      relations={relations}
      versionQuery={versionQuery}
      isLoadingRelations={isLoadingRelations}
      relationsError={relationsError}
    />
  );
}
