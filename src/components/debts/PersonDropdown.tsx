"use client";

import { useEffect, useRef } from "react";
import type { PersonSelection } from "@/lib/supabase/people";
import type { Person } from "@/types/database";

const ADD_NEW_SENTINEL = "__add_new__";

interface PersonDropdownProps {
  id?: string;
  label?: string;
  people: readonly Person[];
  value: PersonSelection | null;
  onChange: (next: PersonSelection | null) => void;
  /** Person IDs already chosen in sibling rows of the same split (excluded from options). */
  excludedPersonIds?: readonly string[];
  disabled?: boolean;
  error?: string | null;
  placeholder?: string;
}

export function PersonDropdown({
  id,
  label,
  people,
  value,
  onChange,
  excludedPersonIds = [],
  disabled = false,
  error = null,
  placeholder = "Select a person",
}: PersonDropdownProps) {
  const newNameInputRef = useRef<HTMLInputElement>(null);
  const isAddingNew = value?.mode === "new";

  const currentExistingId = value?.mode === "existing" ? value.personId : "";
  const availablePeople = people.filter(
    (person) =>
      person.id === currentExistingId ||
      !excludedPersonIds.includes(person.id),
  );

  const newName = value?.mode === "new" ? value.name : null;

  useEffect(() => {
    if (isAddingNew && newName === "") {
      newNameInputRef.current?.focus();
    }
  }, [isAddingNew, newName]);

  const selectExistingValue =
    value?.mode === "existing" ? value.personId : "";

  return (
    <div className="min-w-0">
      {label ? (
        <label
          htmlFor={id}
          className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
        >
          {label}
        </label>
      ) : null}

      {isAddingNew ? (
        <div className="space-y-1.5">
          <input
            ref={newNameInputRef}
            id={id}
            type="text"
            disabled={disabled}
            maxLength={60}
            autoComplete="off"
            placeholder="Enter name (e.g. Ayush)"
            value={value.name}
            onChange={(event) =>
              onChange({ mode: "new", name: event.target.value })
            }
            className={`h-[46px] w-full rounded-xl border bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] disabled:opacity-60 ${
              error
                ? "border-[var(--semantic-danger)]"
                : "border-[var(--border-subtle)]"
            }`}
          />
          {availablePeople.length > 0 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(null)}
              className="min-h-[32px] text-[13px] font-semibold text-[var(--accent-secondary)] hover:underline disabled:opacity-50"
            >
              Use an existing name
            </button>
          ) : null}
        </div>
      ) : (
        <select
          id={id}
          disabled={disabled}
          value={selectExistingValue}
          onChange={(event) => {
            const next = event.target.value;
            if (next === ADD_NEW_SENTINEL) {
              onChange({ mode: "new", name: "" });
            } else if (next === "") {
              onChange(null);
            } else {
              onChange({ mode: "existing", personId: next });
            }
          }}
          className={`h-[46px] w-full rounded-xl border bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] disabled:opacity-60 ${
            error
              ? "border-[var(--semantic-danger)]"
              : "border-[var(--border-subtle)]"
          }`}
        >
          <option value="">{placeholder}</option>
          {availablePeople.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
          <option value={ADD_NEW_SENTINEL}>+ Add a new name...</option>
        </select>
      )}

      {error ? (
        <p
          role="alert"
          className="mt-1 text-[12px] font-medium text-[var(--semantic-danger)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
