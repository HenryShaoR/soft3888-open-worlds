import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { formatDisplayDate, isSameDay, parseISODate, toISODate } from "../../utils/date";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// The panel is portalled, so it needs its own size up front to decide whether
// there is room below the trigger.
const PANEL_WIDTH = 312;
const PANEL_HEIGHT = 356;

export interface DatePickerProps {
  id: string;
  /** ISO `YYYY-MM-DD`, or an empty string for "not set". */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Latest selectable day, ISO. Defaults to today. */
  max?: string;
  /** Earliest selectable year. */
  minYear?: number;
  placeholder?: string;
}

/**
 * Calendar field that replaces the native date input, which cannot be themed
 * beyond `color-scheme` and makes picking a birth year a long scroll.
 */
export function DatePicker({
  id,
  value,
  onChange,
  disabled = false,
  max,
  minYear = 1900,
  placeholder = "Not set",
}: DatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);

  const selected = useMemo(() => parseISODate(value), [value]);
  const maxDate = useMemo(() => parseISODate(max ?? "") ?? new Date(), [max]);
  const today = useMemo(() => new Date(), []);

  const [view, setView] = useState(() => {
    const start = selected ?? maxDate;
    return { year: start.getFullYear(), month: start.getMonth() };
  });

  const years = useMemo(() => {
    const latest = maxDate.getFullYear();
    return Array.from({ length: latest - minYear + 1 }, (_, index) => latest - index);
  }, [maxDate, minYear]);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const roomBelow = window.innerHeight - rect.bottom;
    const openUpward = roomBelow < PANEL_HEIGHT + 16 && rect.top > PANEL_HEIGHT + 16;

    setAnchor({
      left: Math.min(Math.max(8, rect.left), window.innerWidth - PANEL_WIDTH - 8),
      top: openUpward ? rect.top - PANEL_HEIGHT - 8 : rect.bottom + 8,
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;

    place();
    window.addEventListener("resize", place);
    // Capture phase, so scrolling any ancestor keeps the panel on the field.
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [isOpen, place]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const open = () => {
    const start = selected ?? maxDate;
    setView({ year: start.getFullYear(), month: start.getMonth() });
    setIsOpen(true);
  };

  const shiftMonth = (delta: number) => {
    setView((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const pick = (day: number) => {
    onChange(toISODate(new Date(view.year, view.month, day)));
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const label = selected ? formatDisplayDate(selected) : placeholder;

  // Monday-first, so the weekend sits together at the end of the row.
  const leadingBlanks = (new Date(view.year, view.month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();

  const canGoBack = view.year > minYear || view.month > 0;
  const canGoForward =
    view.year < maxDate.getFullYear() ||
    (view.year === maxDate.getFullYear() && view.month < maxDate.getMonth());

  const selectClass =
    "cursor-pointer rounded-lg border border-white/[0.09] bg-surface-card px-2 py-1.5 text-sm font-semibold text-text-primary outline-none transition hover:border-white/[0.18] focus:border-brand-primary/50";

  const navClass =
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-text-muted transition hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-white/[0.04]";

  return (
    <div className="relative w-full min-w-0">
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (isOpen ? setIsOpen(false) : open())}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`w-full truncate bg-transparent text-left text-base outline-none ${
          disabled ? "pointer-events-none" : "cursor-pointer"
        } ${
          !selected
            ? "text-text-subtle"
            : disabled
              ? "text-text-secondary"
              : "text-text-primary"
        }`}
      >
        {label}
      </button>

      {isOpen &&
        anchor &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Choose a date"
            style={{
              position: "fixed",
              left: anchor.left,
              top: anchor.top,
              width: PANEL_WIDTH,
            }}
            className="z-[60] rounded-2xl border border-white/[0.11] bg-surface-modal p-3.5 shadow-2xl animate-scaleUp"
          >
            {/* Month & year navigation */}
            <div className="mb-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                disabled={!canGoBack}
                aria-label="Previous month"
                className={navClass}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex flex-1 items-center justify-center gap-1.5">
                <select
                  aria-label="Month"
                  value={view.month}
                  onChange={(event) =>
                    setView((current) => ({ ...current, month: Number(event.target.value) }))
                  }
                  className={selectClass}
                >
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index}>
                      {month}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Year"
                  value={view.year}
                  onChange={(event) =>
                    setView((current) => ({ ...current, year: Number(event.target.value) }))
                  }
                  className={selectClass}
                >
                  {years.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                disabled={!canGoForward}
                aria-label="Next month"
                className={navClass}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekday header */}
            <div className="grid grid-cols-7 gap-1 pb-1.5">
              {WEEKDAYS.map((weekday) => (
                <div
                  key={weekday}
                  className="text-center text-2xs font-bold uppercase tracking-wider text-text-subtle"
                >
                  {weekday}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: leadingBlanks }, (_, index) => (
                <div key={`blank-${index}`} />
              ))}

              {Array.from({ length: daysInMonth }, (_, index) => {
                const day = index + 1;
                const date = new Date(view.year, view.month, day);
                const isSelected = Boolean(selected && isSameDay(date, selected));
                const isToday = isSameDay(date, today);
                const isOutOfRange = date > maxDate;

                return (
                  <button
                    key={day}
                    type="button"
                    disabled={isOutOfRange}
                    onClick={() => pick(day)}
                    className={`flex h-9 items-center justify-center rounded-lg text-sm font-medium transition ${
                      isSelected
                        ? "bg-gradient-to-br from-brand-600 to-brand-400 font-bold text-white shadow-md shadow-brand-glow/40"
                        : isOutOfRange
                          ? "cursor-not-allowed text-text-subtle/50"
                          : `cursor-pointer text-text-secondary hover:bg-white/[0.08] hover:text-white ${
                              isToday ? "ring-1 ring-inset ring-brand-primary/45" : ""
                            }`
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-3">
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setIsOpen(false);
                }}
                className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-text-muted transition hover:bg-white/[0.06] hover:text-white"
              >
                Clear
              </button>
              <span className="text-xs text-text-subtle">
                {selected ? label : "No date selected"}
              </span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default DatePicker;
