import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useToast } from "./Toast";
import { applyEditorProposal, applyRelationProposal, applyRelationProposals, worldRelationFromApi, type AIRelationContext, type AIRelationDraft, type AIRelationProposal, type AIDocument, type AIProposal, type ApplyMode, type AIContext, type AITarget, type PendingAIChange } from "../utils/aiChanges";
import type { ChatbotButtonProps } from "../Components/UI/ChatbotButton";
import { fetchWorldEntities, fetchWorldRelations } from "../Components/World/entityConstants";
import type { VersionContext } from "../utils/versioning";

export const ChatbotContext = createContext<(configuration: ChatbotButtonProps | null) => void>(() => {});

/** Connect an existing form to the shared chatbot; no additional UI component. */
export function useAIEditor(
  target: AITarget,
  document: AIDocument,
  onChange: (document: AIDocument) => void,
  ready = true,
  world?: AIDocument,
  relation?: AIRelationContext,
  onRelationsChange?: (relations: AIRelationDraft[]) => void,
  versionContext?: VersionContext | null,
) {
  const configure = useContext(ChatbotContext);
  const location = useLocation();
  const { showToast } = useToast();
  const consumed = useRef<string | null>(null);
  const [worldChoices, setWorldChoices] = useState<AIRelationContext>();
  const editorWorldId = target === "world" ? document.id : undefined;
  useEffect(() => {
    if (!editorWorldId) return;
    const controller = new AbortController();
    const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:8000";
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
    const version = versionContext?.version == null ? undefined : String(versionContext.version);
    Promise.all([
      fetchWorldEntities(apiUrl, editorWorldId, signal, version),
      fetchWorldRelations(apiUrl, editorWorldId, signal, version),
    ])
      .then(([entities, graph]) => {
        if (!controller.signal.aborted) setWorldChoices({ world_id: editorWorldId, relations: [], world_relations: graph.map(worldRelationFromApi),
          entities: entities.map((item) => ({ id: item.entity_id, name: item.name, entity_type: item.entity_type })) });
      })
      .catch(() => { /* Continue document chat while relationship choices are unavailable. */ });
    return () => controller.abort();
  }, [editorWorldId, versionContext?.version]);
  const currentRelation = relation ?? (worldChoices?.world_id === editorWorldId ? worldChoices : undefined);

  useEffect(() => {
    if (!ready) return;
    const context: AIContext = { ...(world ? { world } : {}), [target]: document, ...(currentRelation ? { relation: currentRelation } : {}) };
    configure({
      context,
      versionContext,
      ...(relation && onRelationsChange ? { onApplyRelationBatch: (proposals: AIRelationProposal[]) => {
        onRelationsChange(applyRelationProposals(relation, proposals, "accept"));
      } } : {}),
      handlers: {
        [target]: (proposal: AIProposal, mode: ApplyMode) => {
          const next = applyEditorProposal(document, proposal, mode, relation);
          if (next.relations && !onRelationsChange) throw new Error("Open the entity relationship editor first.");
          onChange(next.document);
          if (next.relations) onRelationsChange?.(next.relations);
        },
        ...(relation && onRelationsChange ? { relation: (proposal: AIProposal, mode: ApplyMode) => {
          if (proposal.target !== "relation") throw new Error("Invalid relationship change.");
          onRelationsChange(applyRelationProposal(relation, proposal, mode));
        } } : {}),
      },
    });
    return () => configure(null);
  }, [configure, target, document, onChange, ready, world, relation, currentRelation, onRelationsChange, versionContext]);

  useEffect(() => {
    const pending = location.state?.aiChange as PendingAIChange | undefined;
    if (!ready || !pending || consumed.current === location.key) return;
    const isRelation = pending.proposal?.target === "relation" && target === "entity";
    if (isRelation ? !relation || !onRelationsChange : pending.proposal?.target !== target) return;
    if (pending.proposal.target !== "relation" && pending.proposal.relationships?.length && (!relation || !onRelationsChange)) return;
    consumed.current = location.key;
    try {
      if (pending.proposal.target === "relation" && relation && onRelationsChange) {
        onRelationsChange(applyRelationProposal(relation, pending.proposal, pending.mode));
      } else {
        const next = applyEditorProposal(document, pending.proposal, pending.mode, relation);
        onChange(next.document);
        if (next.relations) onRelationsChange?.(next.relations);
      }
      showToast("AI change applied to the draft. Review it before saving.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not apply the AI change.", "error");
    }
    // Consume navigation state without remounting the chatbot or replaying on refresh.
    const state = window.history.state;
    if (state?.usr?.aiChange) {
      const usr = { ...state.usr };
      delete usr.aiChange;
      window.history.replaceState({ ...state, usr }, "");
    }
  }, [ready, location.key, location.state, target, document, onChange, showToast, relation, onRelationsChange]);
}
