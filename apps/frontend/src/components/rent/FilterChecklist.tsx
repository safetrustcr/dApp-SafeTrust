"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";

interface FilterChecklistProps<T extends string> {
  legend: string;
  options: ReadonlyArray<{ value: T; label: string; count: number }>;
  selected: readonly T[];
  onToggle: (value: T) => void;
}

/** A checkbox group that shows how many stays each option would give. */
export function FilterChecklist<T extends string>({
  legend,
  options,
  selected,
  onToggle,
}: FilterChecklistProps<T>) {
  const id = useId();

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-foreground">
        {legend}
      </legend>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">No options yet.</p>
      ) : (
        <ul>
          {options.map(({ value, label, count }) => {
            const checked = selected.includes(value);
            // Never offer a dead end, but always let a choice be undone.
            const disabled = count === 0 && !checked;
            const optionId = `${id}-${value}`;
            return (
              <li key={value}>
                <div
                  className={`flex min-h-9 items-center gap-2.5 text-sm ${
                    disabled ? "text-muted-foreground" : "text-foreground"
                  }`}
                >
                  <Checkbox
                    id={optionId}
                    checked={checked}
                    disabled={disabled}
                    onCheckedChange={() => onToggle(value)}
                    className="rounded-[4px] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  <label
                    htmlFor={optionId}
                    className={disabled ? "cursor-not-allowed" : "cursor-pointer"}
                  >
                    {label}
                  </label>
                  <span
                    aria-label={`${count} ${count === 1 ? "stay" : "stays"}`}
                    className="ml-auto text-xs tabular-nums text-muted-foreground"
                  >
                    {count}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
