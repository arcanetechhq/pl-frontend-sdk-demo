import { useEffect, useId, useRef, useState } from "react";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

interface PayoutDateTimeFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function PayoutDateTimeField(props: PayoutDateTimeFieldProps) {
  const fieldId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = parseLocalDateTime(props.value);
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    startOfMonth(selected ?? new Date()),
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    function closeOnOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  function chooseDay(day: Date) {
    const base = selected ?? new Date();
    props.onChange(
      formatLocalDateTime(
        new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          base.getHours(),
          base.getMinutes(),
        ),
      ),
    );
    setVisibleMonth(startOfMonth(day));
  }

  function chooseTime(hours: number, minutes: number) {
    const base = selected ?? new Date();
    props.onChange(
      formatLocalDateTime(
        new Date(
          base.getFullYear(),
          base.getMonth(),
          base.getDate(),
          hours,
          minutes,
        ),
      ),
    );
  }

  return (
    <div className="datetime-field" ref={rootRef}>
      <span id={fieldId}>Payout time</span>
      <div className="datetime-trigger-row">
        <button
          type="button"
          className="datetime-trigger"
          aria-labelledby={fieldId}
          aria-expanded={open}
          onClick={() => {
            setVisibleMonth(startOfMonth(selected ?? new Date()));
            setOpen((current) => !current);
          }}
        >
          {selected ? formatDisplay(selected) : "As soon as possible"}
        </button>
        {selected ? (
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              props.onChange("");
              setOpen(false);
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          className="datetime-popover"
          role="dialog"
          aria-label="Payout time"
        >
          <div className="datetime-month">
            <button
              type="button"
              className="button-secondary"
              aria-label="Previous month"
              onClick={() => setVisibleMonth(shiftMonth(visibleMonth, -1))}
            >
              ‹
            </button>
            <strong>
              {visibleMonth.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </strong>
            <button
              type="button"
              className="button-secondary"
              aria-label="Next month"
              onClick={() => setVisibleMonth(shiftMonth(visibleMonth, 1))}
            >
              ›
            </button>
          </div>
          <div className="datetime-weekdays">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="datetime-days">
            {monthDays(visibleMonth).map((day) => {
              const inMonth = day.getMonth() === visibleMonth.getMonth();
              const isSelected = selected !== null && sameDay(day, selected);
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  className={isSelected ? "is-selected" : ""}
                  aria-pressed={isSelected}
                  data-outside={inMonth ? undefined : "true"}
                  onClick={() => chooseDay(day)}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>
          <div className="datetime-time">
            <TimeStepper
              label="Hour"
              value={selected?.getHours() ?? 0}
              max={23}
              onChange={(hours) =>
                chooseTime(hours, selected?.getMinutes() ?? 0)
              }
            />
            <TimeStepper
              label="Minute"
              value={selected?.getMinutes() ?? 0}
              max={59}
              onChange={(minutes) =>
                chooseTime(selected?.getHours() ?? 0, minutes)
              }
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TimeStepper(props: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      {props.label}
      <span className="datetime-stepper">
        <button
          type="button"
          className="button-secondary"
          aria-label={`Decrease ${props.label}`}
          onClick={() => props.onChange(wrap(props.value - 1, props.max))}
        >
          −
        </button>
        <output>{String(props.value).padStart(2, "0")}</output>
        <button
          type="button"
          className="button-secondary"
          aria-label={`Increase ${props.label}`}
          onClick={() => props.onChange(wrap(props.value + 1, props.max))}
        >
          +
        </button>
      </span>
    </label>
  );
}

function wrap(value: number, max: number): number {
  if (value < 0) {
    return max;
  }
  if (value > max) {
    return 0;
  }
  return value;
}

function parseLocalDateTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute] = match;
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
}

function formatLocalDateTime(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDisplay(date: Date): string {
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function shiftMonth(month: Date, offset: number): Date {
  return new Date(month.getFullYear(), month.getMonth() + offset, 1);
}

function monthDays(month: Date): Date[] {
  const first = startOfMonth(month);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

function sameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}
