import { useState, type KeyboardEvent } from "react";
import { Badge } from "../UI/Badge";
import { Plus, Tag as TagIcon } from "lucide-react";

export interface TagInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  maxTags?: number;
  placeholder?: string;
  presetTags?: string[];
  disabled?: boolean;
}

const DEFAULT_PRESET_TAGS = [
  "Fantasy",
  "Sci-Fi",
  "Cyberpunk",
  "High Magic",
  "Space Opera",
  "Post-Apocalyptic",
  "Steampunk",
  "Dark Fantasy",
  "Solarpunk",
  "Eldritch Lore",
  "Tabletop RPG",
  "Mythology",
];

export function TagInput({
  tags,
  onChange,
  maxTags = 10,
  placeholder = "Type tag and press Enter...",
  presetTags = DEFAULT_PRESET_TAGS,
  disabled = false,
}: TagInputProps) {
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState("");

  const addTag = (rawTag: string) => {
    const trimmed = rawTag.trim().replace(/^#/, "");
    if (!trimmed) return;

    if (tags.length >= maxTags) {
      setInputError(`Maximum ${maxTags} tags allowed.`);
      return;
    }

    if (tags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      setInputError("Tag already exists.");
      return;
    }

    if (trimmed.length > 25) {
      setInputError("Tag must be 25 characters or less.");
      return;
    }

    onChange([...tags, trimmed]);
    setInputValue("");
    setInputError("");
  };

  const removeTag = (indexToRemove: number) => {
    onChange(tags.filter((_, i) => i !== indexToRemove));
    setInputError("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTag(inputValue);
    } else if (e.key === "Backspace" && !inputValue && tags.length > 0) {
      removeTag(tags.length - 1);
    }
  };

  const availablePresets = presetTags.filter(
    (preset) => !tags.some((t) => t.toLowerCase() === preset.toLowerCase())
  );

  return (
    <div className="space-y-3">
      {/* Tag Input Box */}
      <div
        className={`flex flex-wrap items-center gap-2 rounded-xl border bg-white/[0.04] p-2.5 transition-all ${
          inputError
            ? "border-red-500/50 ring-2 ring-red-500/10"
            : "border-white/[0.1] hover:border-white/[0.18] focus-within:border-[#8d74ff]/60 focus-within:bg-white/[0.06] focus-within:ring-2 focus-within:ring-[#8d74ff]/20"
        } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
      >
        <div className="flex items-center text-[#727785] pl-1.5 shrink-0">
          <TagIcon className="h-4 w-4" />
        </div>

        {tags.map((tag, index) => (
          <Badge
            key={`${tag}-${index}`}
            variant="purple"
            size="md"
            onRemove={disabled ? undefined : () => removeTag(index)}
          >
            #{tag}
          </Badge>
        ))}

        {tags.length < maxTags && (
          <input
            type="text"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setInputError("");
            }}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              if (inputValue.trim()) {
                addTag(inputValue);
              }
            }}
            placeholder={tags.length === 0 ? placeholder : "Add another..."}
            disabled={disabled}
            className="min-w-[140px] flex-1 bg-transparent px-2 py-1 text-sm text-[#efedf4] placeholder-[#6e727e] outline-none"
          />
        )}
      </div>

      {inputError && (
        <p className="text-xs text-red-400 font-medium">{inputError}</p>
      )}

      {/* Quick Add Preset Tags */}
      {availablePresets.length > 0 && tags.length < maxTags && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6c707d] mr-1">
            Suggested:
          </span>
          {availablePresets.slice(0, 7).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => addTag(preset)}
              disabled={disabled}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-[#9a9ead] transition hover:border-[#8d74ff]/40 hover:bg-[#8d74ff]/10 hover:text-[#d3c7ff] cursor-pointer active:scale-95"
            >
              <Plus className="h-3 w-3 text-[#797d8b]" />
              <span>{preset}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default TagInput;
