"use client";
import { Popover } from "@base-ui/react/popover";
import type { ReactNode } from "react";

/** Yuvarlak "i": üzerine gelince, dokununca veya klavyeyle açılan açıklama balonu. Düğme veya bağlantı içine konmaz. */
export function Bilgi({ label, children }: { /** Neyin açıklandığı, ör. "ROAS" */ label: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger openOnHover delay={120} closeDelay={80} aria-label={`${label} nedir?`}
        className="relative inline-grid size-4 shrink-0 place-items-center rounded-full border border-current align-[-0.15em] font-sans text-[0.625rem] leading-none font-semibold text-soluk transition-colors duration-150 before:absolute before:-inset-2 before:content-[''] hover:text-ana data-[popup-open]:text-ana">
        <span aria-hidden="true">i</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} collisionPadding={12} className="z-50 outline-none">
          <Popover.Popup className="acilir max-w-72 rounded-md border border-cizgi bg-yuzey-2 px-3.5 py-2.5 text-left font-sans text-sm leading-snug font-normal tracking-normal whitespace-normal text-murekkep shadow-acilir outline-none">
            <Popover.Title className="mb-0.5 font-sans text-sm font-semibold tracking-normal">{label}</Popover.Title>
            <Popover.Description render={<div />}>{children}</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
