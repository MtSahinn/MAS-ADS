import type { ReactNode } from "react";

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-kart)] bg-yuzey px-5 py-12 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-prose text-sm text-soluk">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
