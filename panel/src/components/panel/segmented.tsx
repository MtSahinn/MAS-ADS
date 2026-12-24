"use client";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <ToggleGroup aria-label={label} value={[value]} onValueChange={(v) => { const next = v[0] as T | undefined; if (next) onChange(next); }} className="flex w-fit max-w-full [scrollbar-width:none] overflow-x-auto rounded-md border border-cizgi p-0.5">
      {options.map((o) => (
        <Toggle key={o.value} value={o.value} className="min-h-8.5 rounded px-3 text-sm whitespace-nowrap text-soluk -outline-offset-2 transition-colors duration-150 hover:text-murekkep data-[pressed]:bg-cizgi data-[pressed]:font-medium data-[pressed]:text-murekkep">{o.label}</Toggle>
      ))}
    </ToggleGroup>
  );
}
