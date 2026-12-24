"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Notice } from "@/components/ui";

export type FormState = { ok: boolean; message: string } | null;
type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string; pendingText: string; variant?: "primary" | "secondary" | "danger" | "quiet" | "ghost";
  /** Doluysa işlem önce bu metinle onaylatılır. */
  confirm?: { text: string; yes: string };
  className?: string; children?: ReactNode;
};

export function ActionForm({ action, submit, pendingText, variant = "secondary", confirm, className, children }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [asking, setAsking] = useState(false);
  // Başarı kısa bildirimdir; hata, okunup düzeltilebilsin diye formda kalır.
  useEffect(() => { if (state?.ok) toast.success(state.message); }, [state]);
  return (
    <form action={(form) => { setAsking(false); run(form); }} className={className}>
      {children}
      {confirm && asking ? (
        <div role="group" aria-label="Onay" className="space-y-2">
          <p className="text-sm">{confirm.text}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger">{confirm.yes}</Button>
            <Button type="button" variant="secondary" autoFocus onClick={() => setAsking(false)}>Vazgeç</Button>
          </div>
        </div>
      ) : confirm ? (
        <Button type="button" variant={variant} disabled={pending} onClick={() => setAsking(true)}>{pending ? pendingText : submit}</Button>
      ) : (
        <Button type="submit" variant={variant} disabled={pending}>{pending ? pendingText : submit}</Button>
      )}
      {state && !state.ok && !pending && <div className="mt-2 w-full"><Notice tone="bad">{state.message}</Notice></div>}
    </form>
  );
}
