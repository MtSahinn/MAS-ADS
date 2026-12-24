"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useOptimistic, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { chooseCustomerAction } from "@/app/admin/actions";
import { Select } from "@/components/ui/select";
import type { ChoiceCustomer } from "@/lib/customer-choice";

const ALL = "hepsi";
type Choice = { customers: ChoiceCustomer[]; /** null: tüm müşteriler */ selected: string | null; pick: (id: string | null) => void; pending: boolean };
const ChoiceContext = createContext<Choice | null>(null);
export function useCustomerChoice(): Choice {
  const c = useContext(ChoiceContext);
  if (!c) throw new Error("useCustomerChoice yalnızca CustomerChoiceProvider içinde kullanılır.");
  return c;
}

/** Bütün yönetici sayfalarının ortak müşteri seçimi. */
export function CustomerChoiceProvider({ customers, selected, children }: { customers: ChoiceCustomer[]; selected: string | null; children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(selected);
  // Müşteri raporunun adresi müşteriyi zaten söyler; orada adres geçerlidir.
  const reportId = /^\/admin\/panel\/([^/]+)/.exec(usePathname())?.[1] ?? null;

  const save = (id: string | null, then?: () => void) => start(async () => {
    setShown(id);
    try { await chooseCustomerAction(id); then?.(); }
    catch { toast.error("Müşteri değiştirilemedi. Biraz sonra tekrar deneyin."); }
  });
  function pick(id: string | null) {
    if (!reportId) return save(id);
    if (id) return start(() => router.push(`/admin/panel/${id}${window.location.search}`));
    save(null, () => router.push("/admin"));
  }
  // Raporu açılan müşteri seçili olur; Harita ve Paylaşımlar'a geçince aynı müşteri kalır. Yalnızca rapor değişince çalışır.
  useEffect(() => {
    if (reportId && reportId !== selected) save(reportId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId]);

  return <ChoiceContext value={{ customers, selected: reportId ?? shown, pick, pending }}>{children}</ChoiceContext>;
}

export function CustomerSelect({ className }: { className?: string }) {
  const { customers, selected, pick } = useCustomerChoice();
  return (
    <Select label="Müşteri" className={className} value={selected ?? ALL} onChange={(v) => pick(v === ALL ? null : v)}
      options={[{ value: ALL, label: "Tüm müşteriler" }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} />
  );
}

/** Yeni müşterinin verisi gelirken önceki görünüm soluk halde yerinde kalır. */
export function CustomerChoiceBody({ children }: { children: ReactNode }) {
  const { pending } = useCustomerChoice();
  return (
    <div aria-busy={pending} className={`transition-opacity ${pending ? "opacity-55" : ""}`}>
      <span role="status" className="sr-only">{pending ? "Yükleniyor…" : ""}</span>
      {children}
    </div>
  );
}
