import { createContext, useContext, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useToast } from "./Toast";
import { applyProposal, type AIDocument, type AIProposal, type ApplyMode, type AIContext, type AITarget, type PendingAIChange } from "../utils/aiChanges";
import type { ChatbotButtonProps } from "../Components/UI/ChatbotButton";

export const ChatbotContext = createContext<(configuration: ChatbotButtonProps | null) => void>(() => {});

/** Connect an existing form to the shared chatbot; no additional UI component. */
export function useAIEditor(
  target: AITarget,
  document: AIDocument,
  onChange: (document: AIDocument) => void,
  ready = true,
  world?: AIDocument,
) {
  const configure = useContext(ChatbotContext);
  const location = useLocation();
  const { showToast } = useToast();
  const consumed = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    const context: AIContext = { ...(world ? { world } : {}), [target]: document };
    configure({
      context,
      handlers: { [target]: (proposal: AIProposal, mode: ApplyMode) => onChange(applyProposal(document, proposal, mode)) },
    });
    return () => configure(null);
  }, [configure, target, document, onChange, ready, world]);

  useEffect(() => {
    const pending = location.state?.aiChange as PendingAIChange | undefined;
    if (!ready || !pending || pending.proposal?.target !== target || consumed.current === location.key) return;
    consumed.current = location.key;
    try {
      onChange(applyProposal(document, pending.proposal, pending.mode));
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
  }, [ready, location.key, location.state, target, document, onChange, showToast]);
}
