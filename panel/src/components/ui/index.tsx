import { cva, type VariantProps } from "class-variance-authority";
import clsx from "clsx";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

const button = cva("basilir inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45", {
  variants: {
    variant: {
      primary: "border border-ana-kenar bg-ana-dolgu text-ana-ustu hover:bg-ana-dolgu-2",
      secondary: "border border-cizgi hover:border-soluk/60 hover:bg-yuzey-2",
      danger: "bg-hata text-zemin hover:bg-hata/85",
      quiet: "text-ana hover:bg-ana-acik",
      ghost: "text-soluk hover:bg-yuzey-2 hover:text-murekkep",
    },
  },
  defaultVariants: { variant: "primary" },
});
type Variant = NonNullable<VariantProps<typeof button>["variant"]>;
export const buttonClass = (variant: Variant = "primary") => button({ variant });

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={clsx(button({ variant }), className)} {...p} />;
}

export function Field({ label, hint, error, id, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; hint?: string; error?: string }) {
  const desc = error ? `${id}-hata` : hint ? `${id}-ipucu` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={desc} className={clsx("h-11 w-full rounded-md border bg-zemin px-3 text-base", error ? "border-hata" : "border-kenar hover:border-soluk")} {...p} />
      {error ? <p id={`${id}-hata`} className="mt-1 text-sm text-hata">{error}</p> : hint ? <p id={`${id}-ipucu`} className="mt-1 text-sm text-soluk">{hint}</p> : null}
    </div>
  );
}

export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("min-w-0 rounded-[var(--radius-kart)] bg-yuzey p-5", className)}>
      {(title || action) && <div className="mb-4 flex flex-wrap items-center justify-between gap-3">{title && <h2 className="text-lg font-semibold">{title}</h2>}{action}</div>}
      {children}
    </section>
  );
}

export function PageHeader({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-semibold">{title}</h1>{description && <p className="mt-1.5 max-w-prose text-sm text-soluk">{description}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

type Tone = "neutral" | "good" | "warn" | "bad";
const tones: Record<Tone, string> = { neutral: "bg-yuzey-2 text-soluk", good: "bg-iyi-acik text-iyi", warn: "bg-uyari-acik text-uyari", bad: "bg-hata-acik text-hata" };
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={clsx("inline-flex items-center rounded px-1.5 py-0.5 font-sans text-xs font-medium tracking-normal whitespace-nowrap", tones[tone])}>{children}</span>;
}
export function Notice({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <div role={tone === "bad" ? "alert" : "status"} className={clsx("rounded-md px-4 py-3 text-sm", tones[tone])}>{children}</div>;
}
