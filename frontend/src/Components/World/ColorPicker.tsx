import { ENTITY_GLYPH_COLOR_PRESETS } from "./entityConstants";

// One picker for both the relation line and the entity glyph: a row of presets
// for the common case, and the native colour input for anything else. The
// presets double as a hint that the swatch is editable at all, which a bare
// colour input on a dark surface does not communicate.
export function ColorPicker({
  value,
  onChange,
  label,
  presets = ENTITY_GLYPH_COLOR_PRESETS,
}: {
  value: string;
  onChange: (color: string) => void;
  label: string;
  presets?: { value: string; label: string }[];
}) {
  const normalised = value.toLowerCase();

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((preset) => {
          const isSelected = preset.value.toLowerCase() === normalised;

          return (
            <button
              key={preset.value}
              type="button"
              onClick={() => onChange(preset.value)}
              title={preset.label}
              aria-label={`${label}: ${preset.label}`}
              aria-pressed={isSelected}
              className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                isSelected
                  ? "border-white ring-2 ring-white/30"
                  : "border-white/15"
              }`}
              style={{ backgroundColor: preset.value }}
            />
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${label}: custom colour`}
          className="h-8 w-11 cursor-pointer rounded-lg border border-white/10 bg-transparent p-0.5"
        />
        <span className="text-[11px] font-semibold text-[#8d93a5]">
          {value.toUpperCase()}
        </span>
      </div>
    </div>
  );
}
