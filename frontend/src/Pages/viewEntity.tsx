import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Edit3, Layers, MapPin } from "lucide-react";

import { useToast } from "../Context";
import { Badge } from "../Components/UI/Badge";
import { Button } from "../Components/UI/Button";
import { Card } from "../Components/UI/Card";
import { MarkdownPreview } from "../Components/Markdown/MarkdownPreview";
import {
  entityTypeLabel,
  type ApiEntity,
} from "../Components/World/entityConstants";

export default function ViewEntityPage() {
  const { worldId, entityId } = useParams<{ worldId: string; entityId: string }>();
  const [searchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");

  const navigate = useNavigate();
  const { showToast } = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  const [entity, setEntity] = useState<ApiEntity | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const requestKey = `${worldId}/${entityId}/${versionQuery ?? ""}`;
  const isLoading = loadedFor !== requestKey;

  useEffect(() => {
    let ignore = false;

    if (!worldId || !entityId) return;

    const url = versionQuery
      ? `${API_URL}/worlds/${worldId}/entities/${entityId}?version=${encodeURIComponent(versionQuery)}`
      : `${API_URL}/worlds/${worldId}/entities/${entityId}`;

    Promise.all([
      fetch(url, { credentials: "include" }),
      fetch(`${API_URL}/worlds/${worldId}`, { credentials: "include" }),
    ])
      .then(async ([entityRes, worldRes]) => {
        if (ignore) return;

        const entityData = await entityRes.json().catch(() => ({}));

        if (!entityRes.ok) {
          setEntity(null);
          setErrorMessage(entityData.error || "Unable to load this entry");
          return;
        }

        setEntity(entityData.entity as ApiEntity);
        setErrorMessage(null);

        // Editing follows the world, so a former collaborator is offered
        // nothing here even on an entry they wrote.
        if (worldRes.ok) {
          const worldData = await worldRes.json().catch(() => ({}));
          setCanEdit(Boolean(worldData.world?.can_edit) && !versionQuery);
        }
      })
      .catch((err) => {
        if (ignore) return;
        console.error("Failed to load entity:", err);
        setEntity(null);
        setErrorMessage("Network error while loading this entry");
      })
      .finally(() => {
        if (!ignore) setLoadedFor(requestKey);
      });

    return () => {
      ignore = true;
    };
  }, [API_URL, worldId, entityId, versionQuery, requestKey]);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <div className="animate-pulse space-y-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6">
          <div className="h-6 w-56 rounded bg-white/10" />
          <div className="h-3 w-full rounded bg-white/5" />
          <div className="h-3 w-3/4 rounded bg-white/5" />
        </div>
      </div>
    );
  }

  if (!entity) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-16 text-center">
          <Layers className="mb-3 h-10 w-10 text-[#7d8294]" />
          <h1 className="text-base font-bold text-white">Entry not found</h1>
          <p className="mt-1 max-w-sm text-xs text-[#8c909f]">
            {errorMessage ?? "This entry may have been removed."}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-6"
            onClick={() => navigate(`/worlds/${worldId}?tab=entities`)}
          >
            Back to realm
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <Link
        to={`/worlds/${worldId}?tab=entities`}
        className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-[#8c909f] transition hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to realm
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white">{entity.name}</h1>
            <Badge variant="purple" size="sm">
              {entityTypeLabel(entity.entity_type)}
            </Badge>
          </div>

          <span className="mt-1 flex items-center gap-1.5 text-xs text-[#8e92a2]">
            <MapPin className="h-3 w-3 text-[#8d74ff]" />
            {versionQuery
              ? `As recorded in version ${versionQuery}`
              : "Current version"}
          </span>
        </div>

        {canEdit && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate(`/worlds/${worldId}/entities/${entityId}/edit`)}
            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
          >
            Edit entry
          </Button>
        )}
      </div>

      {entity.images.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entity.images.map((image) => (
            <img
              key={image.image_hash}
              src={image.image_url}
              alt={image.alt ?? entity.name}
              className="h-44 w-full rounded-xl border border-white/[0.08] object-cover"
              onError={() => showToast("An image failed to load", "info")}
            />
          ))}
        </div>
      )}

      <Card>
        <div className="p-5 sm:p-6">
          {entity.description ? (
            <MarkdownPreview content={entity.description} />
          ) : (
            <p className="text-sm text-[#8c909f]">
              No description has been written for this entry yet.
            </p>
          )}
        </div>
      </Card>

      {entity.tags.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-1.5">
          {entity.tags.map((tag) => (
            <span
              key={tag}
              className="rounded bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-[#a5a2b5]"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
