/**
 * CustomChipInput
 *
 * "+ Custom" chip that expands inline to a sanitized text input.
 * Used in Preferences and Cooking Methods accordions to let users add
 * free-form entries on top of the canonical taxonomy.
 *
 * ## Modification Guide
 * - **Sanitization**: Strip angle brackets, trim, cap at MAX_LENGTH.
 * - **Submit**: Enter or blur commits; Escape cancels.
 * - **Visual parity**: Matches the toggle-chip class in PreferencesAccordion.
 */

import { useRef, useState, useEffect, KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

const MAX_LENGTH = 80;

export interface CustomChipInputProps {
  placeholder?: string;
  addLabel?: string;
  disabled?: boolean;
  onAdd: (value: string) => void;
}

function sanitize(raw: string): string {
  return raw.replace(/[<>]/g, "").trim().slice(0, MAX_LENGTH);
}

export function CustomChipInput({
  placeholder = "Type and press Enter",
  addLabel = "+ Custom",
  disabled,
  onAdd,
}: CustomChipInputProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const commit = () => {
    const clean = sanitize(value);
    if (clean) onAdd(clean);
    setValue("");
    setEditing(false);
  };

  const cancel = () => {
    setValue("");
    setEditing(false);
  };

  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  };

  if (!editing) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setEditing(true)}
        className={cn(
          "px-3 py-1.5 text-sm rounded-full border border-dashed transition-all",
          "border-stone/40 text-stone hover:border-gold hover:text-charcoal",
          disabled && "opacity-50 cursor-not-allowed"
        )}
      >
        {addLabel}
      </button>
    );
  }

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={handleKey}
      onBlur={commit}
      maxLength={MAX_LENGTH}
      placeholder={placeholder}
      className={cn(
        "px-3 py-1.5 text-sm rounded-full border bg-ivory text-charcoal",
        "border-gold focus:outline-none focus:ring-2 focus:ring-gold/20",
        "w-44"
      )}
    />
  );
}
