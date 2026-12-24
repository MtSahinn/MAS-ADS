"use client";
import { Select as Base } from "@base-ui/react/select";
import clsx from "clsx";

export type Option = { value: string; label: string };
type Props = {
  options: Option[]; label: string; value?: string; defaultValue?: string; onChange?: (v: string) => void;
  /** Form alanı adı; doluysa değer formla gönderilir. */
  name?: string; id?: string; required?: boolean; placeholder?: string; className?: string;
};

export function Select({ options, label, value, defaultValue, onChange, name, id, required, placeholder = "Seçin", className }: Props) {
  return (
    <Base.Root items={options} name={name} required={required} value={value} defaultValue={defaultValue ?? (value === undefined ? null : undefined)} onValueChange={(v) => { if (v !== null) onChange?.(v); }}>
      <Base.Trigger id={id} aria-label={label} className={clsx("inline-flex h-10 items-center justify-between gap-3 rounded-md border border-cizgi px-3 text-left text-sm hover:border-soluk/60 data-[popup-open]:border-soluk/60", className)}>
        <Base.Value placeholder={placeholder} />
        <Base.Icon className="text-soluk"><svg width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true"><path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></Base.Icon>
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50 outline-none">
          <Base.Popup className="acilir max-h-[min(22rem,var(--available-height))] min-w-[var(--anchor-width)] overflow-y-auto rounded-md border border-cizgi bg-yuzey-2 p-1 text-sm shadow-xl shadow-black/50 outline-none">
            {options.map((o) => (
              <Base.Item key={o.value} value={o.value} className="flex min-h-9 cursor-default items-center justify-between gap-6 rounded px-2.5 outline-none data-[highlighted]:bg-cizgi data-[selected]:text-ana-koyu">
                <Base.ItemText>{o.label}</Base.ItemText>
                <Base.ItemIndicator><svg width="12" height="9" viewBox="0 0 12 9" fill="none" aria-hidden="true"><path d="m1 4.5 3.2 3L11 1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></Base.ItemIndicator>
              </Base.Item>
            ))}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
