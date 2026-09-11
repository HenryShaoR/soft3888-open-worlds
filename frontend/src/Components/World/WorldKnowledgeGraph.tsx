import { KnowledgeGraph } from "./KnowledgeGraph";
import type { ApiEntity, ApiEntityRelation } from "./entityConstants";

export interface WorldKnowledgeGraphProps {
  worldId: string;
  entities: ApiEntity[];
  relations?: ApiEntityRelation[];
  versionQuery?: string | null;
}

export function WorldKnowledgeGraph(props: WorldKnowledgeGraphProps) {
  return <KnowledgeGraph {...props} />;
}
