import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowUp, BotMessageSquare, ChevronDown, LoaderCircle, Sparkles, X } from "lucide-react";
import { MarkdownEditor } from "../Markdown/MarkdownEditor.tsx";
import { getAIPromptError, parseProposal, type AIContext, type AIProposal, type AITarget, type ApplyMode } from "../../utils/aiChanges";
import { useToast } from "../../Context/Toast";
import Button from "./Button.tsx";

const AI_REQUEST_TIMEOUT_MS = 60000;
const AI_TIMEOUT_MESSAGE = `AI did not respond within ${AI_REQUEST_TIMEOUT_MS / 1000} seconds. Edit your prompt and try again.`;

const SUGGESTED_PROMPTS = [
  "Expand my world's lore with more history and atmosphere.",
  "Develop the cultures and conflicts in my world.",
  "Add distinctive locations to my world's description.",
];

export interface ChatbotButtonProps {
  context?: AIContext;
  handlers?: Partial<Record<AITarget | "relation", (proposal: AIProposal, mode: ApplyMode) => void | Promise<void>>>;
  onApply?: (proposal: AIProposal, mode: ApplyMode) => void | Promise<void>;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposal?: AIProposal;
  applied?: ApplyMode;
  batchId?: string;
}

export function ChatbotButton(props: ChatbotButtonProps) {
  const { showToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  const [expandedBatchMessages, setExpandedBatchMessages] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingMessageIds, setPendingMessageIds] = useState<string[]>([]);
  const [pendingBatchIds, setPendingBatchIds] = useState<string[]>([]);
  const pendingMessageIdsRef = useRef(new Set<string>());
  const pendingBatchIdsRef = useRef(new Set<string>());
  const requestRef = useRef<AbortController | null>(null);
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => () => {
    requestRef.current?.abort();
    requestRef.current = null;
  }, []);

  useEffect(() => {
    if (isOpen) {
      promptRef.current?.focus({ preventScroll: true });
    } else if (restoreFocusRef.current) {
      buttonRef.current?.focus({ preventScroll: true });
      restoreFocusRef.current = false;
    }
  }, [isOpen]);

  useEffect(() => {
    const input = promptRef.current;
    if (!input) return;

    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  }, [isOpen, prompt]);

  useEffect(() => {
    const history = historyRef.current;
    if (history) history.scrollTop = history.scrollHeight;
  }, [isOpen, messages.length, isSubmitting, error]);

  const closePanel = () => {
    restoreFocusRef.current = true;
    setIsOpen(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = prompt;
    if (!text.trim() || requestRef.current) return;
    const promptError = getAIPromptError(text, props.context ?? {});
    if (promptError) {
      setError(promptError);
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    const deadline = performance.now() + AI_REQUEST_TIMEOUT_MS;
    const messageId = crypto.randomUUID();
    const timeout = window.setTimeout(() => {
      if (requestRef.current !== controller) return;
      // Release the form immediately, even if a late response ignores abort.
      requestRef.current = null;
      controller.abort();
      setMessages((previous) => previous.filter((message) => message.id !== messageId));
      setPrompt(text);
      setError(AI_TIMEOUT_MESSAGE);
      setIsSubmitting(false);
    }, AI_REQUEST_TIMEOUT_MS);

    setMessages((previous) => [...previous, { id: messageId, role: "user", content: text }]);
    setPrompt("");
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/ai/chat`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          context: props.context ?? {},
          history: messages.slice(-12).map(({ role, content, applied }) => ({
            role, content: `${applied ? `[User ${applied === "accept" ? "accepted" : "chose to edit"} this proposal]\n` : ""}${content}`.slice(0, 8000),
          })),
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (requestRef.current !== controller) return;
      if (performance.now() >= deadline) throw new Error(AI_TIMEOUT_MESSAGE);
      const result = data && typeof data === "object" ? data as Record<string, unknown> : {};

      if (!response.ok) {
        const message = typeof result.error === "string"
          ? result.error
          : typeof result.detail === "string"
            ? result.detail
            : "Could not generate a response. Please try again.";
        throw new Error(message);
      }
      if (typeof result.response !== "string" || !Array.isArray(result.proposals)) {
        throw new Error("The AI returned an invalid response. Please try again.");
      }
      const proposals = result.proposals.map(parseProposal);
      if (!result.response.trim() && !proposals.length) {
        throw new Error("The AI returned an empty response. Please try again.");
      }
      const replies: ChatMessage[] = proposals.length
        ? proposals.map((proposal) => ({
            id: crypto.randomUUID(),
            role: "assistant",
            content: proposal.content,
            proposal,
            ...(proposal.target !== "relation" && proposal.batch_id ? { batchId: proposal.batch_id } : {}),
          }))
        : [{ id: crypto.randomUUID(), role: "assistant", content: result.response }];
      setMessages((previous) => [...previous, ...replies]);
    } catch (failure) {
      if (requestRef.current !== controller) return;
      setMessages((previous) => previous.filter((message) => message.id !== messageId));
      setPrompt(text);
      setError(failure instanceof TypeError
          ? "Could not connect to the AI service. Please try again."
          : failure instanceof Error
            ? failure.message
            : "Could not generate a response. Please try again.");
    } finally {
      window.clearTimeout(timeout);
      if (requestRef.current === controller) {
        requestRef.current = null;
        setIsSubmitting(false);
      }
    }
  };

  const applyChange = async (message: ChatMessage, mode: ApplyMode): Promise<boolean> => {
    if (!message.proposal) return false;
    if (message.applied) return true;
    if (pendingMessageIdsRef.current.has(message.id)) return false;
    pendingMessageIdsRef.current.add(message.id);
    setPendingMessageIds([...pendingMessageIdsRef.current]);
    try {
      const createAnother = message.proposal.target !== "relation" && message.proposal.operation === "create" && props.context?.[message.proposal.target]?.id;
      const directCreate = mode === "accept" && message.proposal.target !== "relation" && message.proposal.operation === "create";
      const handler = createAnother || directCreate ? props.onApply : props.handlers?.[message.proposal.target] ?? props.onApply;
      if (!handler) throw new Error("Open a creation or edit form to apply this change.");
      await handler(message.proposal, mode);
      setMessages((previous) => previous.map((item) => item.id === message.id ? { ...item, applied: mode } : item));
      setError(null);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not apply this change.");
      return false;
    } finally {
      pendingMessageIdsRef.current.delete(message.id);
      setPendingMessageIds([...pendingMessageIdsRef.current]);
    }
  };

  const handleApplyClick = (event: MouseEvent<HTMLButtonElement>) => {
    const messageId = event.currentTarget.dataset.messageId;
    const mode = event.currentTarget.dataset.mode;
    const message = messagesRef.current.find((item) => item.id === messageId);
    if (message && (mode === "accept" || mode === "edit")) void applyChange(message, mode);
  };

  const acceptAll = async (batchId: string) => {
    if (pendingBatchIdsRef.current.has(batchId)) return;
    const remaining = messages.filter((message) => message.batchId === batchId && !message.applied);
    if (!remaining.length || remaining.some((message) => pendingMessageIdsRef.current.has(message.id))) return;

    pendingBatchIdsRef.current.add(batchId);
    setPendingBatchIds([...pendingBatchIdsRef.current]);
    try {
      let acceptedCount = 0;
      for (const message of remaining) {
        const accepted = await applyChange(message, "accept");
        if (!accepted) break;
        acceptedCount += 1;
      }
      if (acceptedCount === remaining.length) {
        showToast(`${acceptedCount} entities created successfully.`, "success");
      }
    } finally {
      pendingBatchIdsRef.current.delete(batchId);
      setPendingBatchIds([...pendingBatchIdsRef.current]);
    }
  };

  const handleAcceptAllClick = (event: MouseEvent<HTMLButtonElement>) => {
    const batchId = event.currentTarget.dataset.batchId;
    if (batchId) void acceptAll(batchId);
  };

  const lastBatchMessageIds = new Map<string, string>();
  for (const message of messages) {
    if (message.batchId) lastBatchMessageIds.set(message.batchId, message.id);
  }

  return (
    <div
      className={`fixed right-6 z-40 overflow-hidden border border-white/[0.16] bg-[#11141d] text-[#ececf2] transition-[width,height,bottom,border-radius,box-shadow] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:right-12 ${
        isOpen
          ? "bottom-0 h-[min(760px,calc(100dvh-6rem))] w-[min(360px,calc(100vw-3rem))] rounded-t-2xl rounded-b-none shadow-[0_24px_80px_rgba(0,0,0,0.6)]"
          : "bottom-6 h-14 w-14 rounded-[28px] shadow-[0_8px_28px_rgba(125,56,232,0.4)] sm:bottom-12 sm:h-16 sm:w-16 sm:rounded-[32px]"
      }`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br from-[#7d38e8] to-[#00b4d8] transition-opacity duration-300 motion-reduce:transition-none ${isOpen ? "opacity-0" : "opacity-100"}`}
      />
      <section
        id={panelId}
        role="dialog"
        inert={!isOpen}
        aria-hidden={!isOpen}
        aria-labelledby={`${panelId}-title`}
        aria-describedby={`${panelId}-availability`}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.stopPropagation();
            closePanel();
          }
        }}
        className={`absolute inset-y-0 right-0 flex w-[min(360px,calc(100vw-3rem))] flex-col transition-opacity duration-200 motion-reduce:delay-0 motion-reduce:transition-none ${
          isOpen ? "opacity-100 delay-150" : "pointer-events-none opacity-0 delay-0"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#8d74ff]/25 bg-[#8d74ff]/10 text-[#b9a8ff]">
              <BotMessageSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id={`${panelId}-title`} className="text-sm font-semibold text-white">
                AI assistant
              </h2>
              <p className="mt-0.5 text-xs text-[#9599a6]">Your worldbuilding companion</p>
            </div>
          </div>
          <Button
            type="button"
            onClick={closePanel}
            aria-label="Close AI assistant"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#9599a6] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d74ff]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div ref={historyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col justify-center">
              <Sparkles className="mb-3 h-6 w-6 text-[#b9a8ff]" aria-hidden="true" />
              <h3 className="text-lg font-semibold tracking-tight text-white">
                How can I help you build your world?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#9599a6]">
                Ask a question, develop your lore, or create and update entity relationships.
              </p>
              <div className="mt-5 flex flex-col gap-2">
                {SUGGESTED_PROMPTS.map((suggestion) => (
                  <Button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setPrompt(suggestion);
                      promptRef.current?.focus();
                    }}
                    className="cursor-pointer rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5 text-left text-xs leading-relaxed text-[#c9c6d6] transition-colors hover:border-[#8d74ff]/40 hover:bg-[#8d74ff]/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d74ff]"
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div role="log" aria-label="AI conversation" aria-live="polite" className="space-y-4">
              {messages.map((message) => (
                <Fragment key={message.id}>
                <div className={message.role === "user"
                  ? "ml-6 rounded-2xl rounded-br-md border border-[#8d74ff]/20 bg-[#8d74ff]/10 px-4 py-3"
                  : "rounded-2xl rounded-bl-md border border-white/[0.08] bg-white/[0.025] px-4 py-3"}>
                  {message.batchId && message.proposal?.target === "entity" ? (
                    <>
                      <button
                        type="button"
                        aria-expanded={expandedBatchMessages.includes(message.id)}
                        onClick={() => setExpandedBatchMessages((current) => current.includes(message.id)
                          ? current.filter((id) => id !== message.id)
                          : [...current, message.id])}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 text-left text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d74ff]"
                      >
                        <span className="min-w-0 truncate">
                          {typeof message.proposal.arguments.name === "string" ? message.proposal.arguments.name : "New entity"}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#b9a8ff] transition-transform ${expandedBatchMessages.includes(message.id) ? "rotate-180" : ""}`}
                          aria-hidden="true"
                        />
                      </button>
                      {expandedBatchMessages.includes(message.id) && (
                        <MarkdownEditor
                          content={message.content}
                          className="mt-3 min-w-0 break-words [&_p]:text-sm [&_li]:text-sm"
                          readOnly
                        />
                      )}
                    </>
                  ) : message.role === "assistant" ? (
                    <>
                      <p className="mb-1.5 text-[11px] font-semibold text-[#b9a8ff]">AI assistant</p>
                      <MarkdownEditor
                        content={message.content}
                        className="min-w-0 break-words [&_p]:text-sm [&_li]:text-sm"
                        readOnly
                      />
                    </>
                  ) : (
                    <>
                      <p className="mb-1.5 text-[11px] font-semibold text-[#b9a8ff]">You</p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#ececf2]">{message.content}</p>
                    </>
                  )}
                  {message.proposal && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                      {message.proposal.target === "relation" && message.proposal.operation === "update" && (
                        <p className="w-full text-xs text-[#9599a6]">Accept saves relationship changes from a viewing page or applies them to an open draft. Edit opens the entity editor.</p>
                      )}
                      <Button type="button" disabled={Boolean(message.applied) || pendingMessageIds.includes(message.id) || Boolean(message.batchId && pendingBatchIds.includes(message.batchId)) || isSubmitting}
                        data-message-id={message.id}
                        data-mode="accept"
                        onClick={handleApplyClick}
                        className="rounded-lg bg-[#8d74ff] px-3 py-2 text-xs font-medium text-white hover:bg-[#a18cff] disabled:opacity-40">
                        {pendingMessageIds.includes(message.id) ? "Accepting…" : "Accept this change"}
                      </Button>
                      <Button type="button" disabled={Boolean(message.applied) || pendingMessageIds.includes(message.id) || Boolean(message.batchId && pendingBatchIds.includes(message.batchId)) || isSubmitting}
                        data-message-id={message.id}
                        data-mode="edit"
                        onClick={handleApplyClick}
                        className="rounded-lg border border-[#8d74ff]/50 px-3 py-2 text-xs font-medium text-[#c9bdff] hover:bg-[#8d74ff]/10 disabled:opacity-40">
                        Edit this change
                      </Button>
                      {message.applied && <p role="status" className="w-full text-xs text-emerald-300">
                        {message.applied === "accept" ? "Accepted" : "Opened for editing"}.
                      </p>}
                    </div>
                  )}
                </div>
                {message.batchId && lastBatchMessageIds.get(message.batchId) === message.id && (() => {
                  const batchMessages = messages.filter((item) => item.batchId === message.batchId);
                  const allHandled = batchMessages.every((item) => Boolean(item.applied));
                  const batchIsPending = pendingBatchIds.includes(message.batchId);
                  const messageIsPending = batchMessages.some((item) => pendingMessageIds.includes(item.id));
                  return (
                    <div className="rounded-2xl rounded-bl-md border border-[#8d74ff]/30 bg-[#8d74ff]/[0.06] px-4 py-3">
                      <Button
                        type="button"
                        disabled={allHandled || batchIsPending || messageIsPending || isSubmitting}
                        data-batch-id={message.batchId}
                        onClick={handleAcceptAllClick}
                        className="w-full rounded-lg bg-[#8d74ff] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#a18cff] disabled:opacity-40"
                      >
                        {batchIsPending ? "Accepting entities…" : "Accept all"}
                      </Button>
                      {allHandled && <p role="status" className="mt-2 text-center text-xs text-emerald-300">All batch proposals have been handled.</p>}
                    </div>
                  );
                })()}
                </Fragment>
              ))}
            </div>
          )}
          {isSubmitting && (
            <div role="status" className="mt-4 flex items-center gap-2 text-xs text-[#b9a8ff]">
              <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
              Thinking…
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error && (
            <p role="alert" className="mb-3 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs leading-relaxed text-red-200">
              {error}
            </p>
          )}
          <div className="rounded-2xl border border-white/[0.14] bg-[#090c12] p-3 transition-colors focus-within:border-[#8d74ff]/60 focus-within:ring-1 focus-within:ring-[#8d74ff]/20">
            <textarea
              ref={promptRef}
              value={prompt}
              readOnly={isSubmitting}
              aria-busy={isSubmitting}
              maxLength={6000}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229
                ) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              aria-label="Prompt for AI assistant"
              aria-describedby={`${panelId}-hint ${panelId}-availability`}
              placeholder="Ask a question or describe a change…"
              rows={2}
              className="block max-h-40 min-h-14 w-full resize-none overflow-y-auto bg-transparent px-1 py-1 text-base leading-6 text-[#ececf2] outline-none placeholder:text-[#767b8b] disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span id={`${panelId}-hint`} className="text-[10px] text-[#9599a6]">
                Enter to send · Shift+Enter for a new line
              </span>
              <Button
                type="submit"
                disabled={!prompt.trim() || isSubmitting}
                aria-label="Send prompt"
                title="Send prompt"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#8d74ff] text-white transition-colors hover:bg-[#a18cff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b9a8ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090c12] disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-[#656a79]"
              >
                {isSubmitting
                  ? <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  : <ArrowUp className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </div>
          </div>
          <p id={`${panelId}-availability`} className="mt-2.5 text-center text-[11px] text-[#9599a6]">
            Accept creates new worlds and entities immediately, and saves relationship changes. Other updates apply to drafts; Edit opens the form.
          </p>
        </form>
      </section>

      <Button
        ref={buttonRef}
        type="button"
        aria-label="Open AI assistant"
        title="Open AI assistant"
        aria-hidden={isOpen}
        inert={isOpen}
        tabIndex={isOpen ? -1 : 0}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
        className={`absolute inset-0 flex cursor-pointer items-center justify-center rounded-[inherit] text-white transition-opacity duration-150 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b9a8ff] motion-reduce:delay-0 motion-reduce:transition-none ${
          isOpen ? "pointer-events-none opacity-0" : "opacity-100 delay-200"
        }`}
      >
        <BotMessageSquare className="h-7 w-7" aria-hidden="true" />
      </Button>
    </div>
  );
}
