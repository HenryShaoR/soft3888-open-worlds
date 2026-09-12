import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Globe, Search, Tag } from "lucide-react";
import { createSearchParams, parseSearchParams, type SearchCriteria } from "../../utils/worldSearch";
import { fetchWorldSearchSuggestions, type WorldSearchSuggestion } from "../../utils/worldSearchSuggestions";

interface WorldSearchAutocompleteProps {
  value: string;
  criteria?: SearchCriteria;
  apiUrl: string;
  enabled: boolean;
  inputClassName: string;
  placeholder?: string;
  ariaLabel?: string;
  onChange: (value: string) => void;
  onSelect: (value: string) => void;
  onClear?: () => void;
}

type SuggestionState = {
  key: string;
  status: "ready" | "error";
  items: WorldSearchSuggestion[];
};

export function WorldSearchAutocomplete({
  value,
  criteria,
  apiUrl,
  enabled,
  inputClassName,
  placeholder = "Search world names and tags...",
  ariaLabel,
  onChange,
  onSelect,
  onClear,
}: WorldSearchAutocompleteProps) {
  const id = useId();
  const listId = `${id}-suggestions`;
  const listRef = useRef<HTMLUListElement>(null);
  const composingRef = useRef(false);
  const [composing, setComposing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [state, setState] = useState<SuggestionState | null>(null);
  const [selection, setSelection] = useState<{ key: string; index: number } | null>(null);
  const query = createSearchParams({
    genre: "",
    tag: "",
    sort: "relevance",
    page: 1,
    ...criteria,
    search: value,
  }).toString();
  const requestKey = `${apiUrl}:${query}`;
  const open = enabled && focused && !dismissed && !composing && Boolean(value.trim());
  // Hide old suggestions immediately when the text/filter changes, before the
  // next debounced request starts. Never offer options for a previous query.
  const current = state?.key === requestKey ? state : null;
  const items = current?.status === "ready" ? current.items : [];
  const activeIndex = open && selection?.key === requestKey && selection.index < items.length
    ? selection.index : -1;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchWorldSearchSuggestions(apiUrl, parseSearchParams(new URLSearchParams(query)), controller.signal)
        .then((suggestions) => {
          if (!controller.signal.aborted) setState({ key: requestKey, status: "ready", items: suggestions });
        })
        .catch(() => {
          if (!controller.signal.aborted) setState({ key: requestKey, status: "error", items: [] });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [apiUrl, open, query, requestKey]);

  useEffect(() => {
    if (activeIndex >= 0) listRef.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  function choose(suggestion: WorldSearchSuggestion) {
    setDismissed(true);
    setSelection(null);
    // Pass the selected value directly: waiting for a controlled draft update
    // before form submission would risk searching for the previous text.
    onSelect(suggestion.value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (composingRef.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      if (event.key === "Enter") event.preventDefault();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setDismissed(true);
      setSelection(null);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!enabled || !value.trim()) return;
      event.preventDefault();
      setDismissed(false);
      if (!items.length) return;
      const nextIndex = event.key === "ArrowDown"
        ? Math.min(activeIndex + 1, items.length - 1)
        : activeIndex < 0 ? items.length - 1 : Math.max(activeIndex - 1, 0);
      setSelection({ key: requestKey, index: nextIndex });
    } else if (event.key === "Enter") {
      if (activeIndex >= 0) {
        event.preventDefault();
        choose(items[activeIndex]);
      } else {
        // No automatic first-option selection: Enter searches the typed text.
        setDismissed(true);
      }
    } else if (event.key === "Tab") {
      setDismissed(true);
      setSelection(null);
    }
  }

  const statusText = !current
    ? "Finding suggestions…"
    : current.status === "error"
      ? "Suggestions are unavailable. You can still search your text."
      : items.length === 0
        ? "No suggestions found. Press Enter to search your text."
        : `${items.length} suggestions. Use Up and Down to choose, Enter to search, or Escape to close.`;

  return (
    <div className="relative min-w-0 w-full flex-1">
      <label htmlFor={id} className="sr-only">World name or keyword</label>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#727783]" aria-hidden="true" />
      <input
        id={id}
        type="search"
        name="search"
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off"
        value={value}
        onChange={(event) => {
          setDismissed(false);
          setSelection(null);
          onChange(event.target.value);
        }}
        onFocus={() => { setFocused(true); setDismissed(false); setSelection(null); }}
        onBlur={() => { setFocused(false); setSelection(null); }}
        onCompositionStart={() => { composingRef.current = true; setComposing(true); setSelection(null); }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          setComposing(false);
          setDismissed(false);
          onChange(event.currentTarget.value);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={inputClassName}
      />
      {value && onClear && (
        <button
          type="button"
          onClick={onClear}
          className="absolute inset-y-0 right-0 flex items-center pr-3 text-xs text-[#8e93a0] hover:text-white cursor-pointer"
          aria-label="Clear search"
        >
          ✕
        </button>
      )}
      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-[#8d74ff]/40 bg-[#161529] shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
          <p className="border-b border-white/10 px-4 py-2 text-xs text-[#aaaabd]">Suggested searches</p>
          <ul ref={listRef} id={listId} role="listbox" aria-label="World and tag suggestions" aria-busy={!current} className="max-h-72 overflow-y-auto overscroll-contain py-1">
            {items.map((suggestion, index) => {
              const Icon = suggestion.kind === "world" ? Globe : Tag;
              return (
                <li
                  key={`${suggestion.kind}:${suggestion.value}`}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  // Keep focus on the combobox so a mouse click can select
                  // before blur dismisses the popup. Touch scrolling stays native.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(suggestion)}
                  onMouseMove={() => setSelection({ key: requestKey, index })}
                  className={`flex cursor-pointer items-center gap-3 px-4 py-3 text-sm text-[#ececf2] ${index === activeIndex ? "bg-[#8651ec]/25" : "hover:bg-white/[0.06]"}`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-[#b7a1f1]" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words">{suggestion.value}</span>
                  <span className="shrink-0 text-xs text-[#b7adc9]">{suggestion.kind === "world" ? "World" : "Tag"}</span>
                </li>
              );
            })}
          </ul>
          <p role="status" className={items.length ? "sr-only" : "px-4 pb-3 text-xs leading-5 text-[#c5c3d5]"}>{statusText}</p>
        </div>
      )}
    </div>
  );
}
