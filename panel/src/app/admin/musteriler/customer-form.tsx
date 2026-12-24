"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, Notice, buttonClass } from "@/components/ui";
import { createCustomerAction, updateCustomerAction, type CustomerFormState, type CustomerValues } from "./actions";
import { Credentials } from "./credentials";

function Fields({ values, errors = {}, isNew }: { values: CustomerValues; errors?: CustomerFormState["fields"]; isNew: boolean }) {
  return (
    <>
      <Field id="name" name="name" label="Müşteri adı" defaultValue={values.name} error={errors.name} required minLength={2} maxLength={120} autoComplete="off" />
      <Field id="email" name="email" type="email" label="E-posta" hint="Şifre sıfırlama bağlantıları bu adrese gider." defaultValue={values.email} error={errors.email} required maxLength={254} autoComplete="off" />
      {isNew && <Field id="loginId" name="loginId" label="Giriş ID" hint="Müşteri bu ID ile giriş yapar. Sonradan değiştirilemez." defaultValue={values.loginId} error={errors.loginId} required maxLength={32} autoComplete="off" autoCapitalize="characters" spellCheck={false} />}
      <label className="flex min-h-10 cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" name="canManage" defaultChecked={values.canManage} className="mt-0.5 size-5 accent-ana" />
        <span><span className="font-medium">Kampanyalarını yönetebilsin</span><span className="block text-soluk">Kapalıysa müşteri yalnızca görüntüler.</span></span>
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-3">
      <Field id="maxDailyBudget" name="maxDailyBudget" label="Kampanya başına en yüksek günlük bütçe" hint="Boş bırakılırsa müşteri bütçe değiştiremez. Müşteri yalnızca seçilen para birimindeki hesapların bütçesini değiştirebilir." defaultValue={values.maxDailyBudget} error={errors.maxDailyBudget} inputMode="decimal" autoComplete="off" className="sayi" />
        <Field id="budgetCurrency" name="budgetCurrency" label="Para birimi" defaultValue={values.budgetCurrency} error={errors.budgetCurrency} required maxLength={3} list="para-birimleri" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <datalist id="para-birimleri"><option value="TRY" /><option value="EUR" /><option value="USD" /><option value="GBP" /><option value="CHF" /></datalist>
      </div>
    </>
  );
}

export function NewCustomerForm({ suggestedId }: { suggestedId: string }) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(createCustomerAction, {});
  if (state.created) {
    const { customerId, name, mail, loginId, password } = state.created;
    return (
      <div className="space-y-5">
        <Notice tone="good">{name} oluşturuldu.</Notice>
        <Credentials loginId={loginId} password={password} />
        {mail === "sent" && <Notice>Giriş ID ve şifre belirleme bağlantısı müşteriye e-postayla gönderildi.</Notice>}
        {mail === "local" && <Notice tone="warn">SMTP ayarlı değil: e-posta gönderilmedi, .data/outbox klasörüne yazıldı. Bilgileri müşteriye siz iletin.</Notice>}
        {mail === "failed" && <Notice tone="warn">Hoş geldiniz e-postası gönderilemedi. Bilgileri müşteriye siz iletin veya SMTP ayarlarını denetleyin.</Notice>}
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/musteriler/${customerId}`} className={buttonClass()}>Müşteriyi aç</Link>
          <Link href="/admin/musteriler" className={buttonClass("secondary")}>Müşteri listesi</Link>
        </div>
      </div>
    );
  }
  const values = state.values ?? { name: "", email: "", canManage: false, maxDailyBudget: "", budgetCurrency: "TRY", loginId: suggestedId };
  return (
    <form action={action} className="space-y-5">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <Fields values={values} errors={state.fields} isNew />
      <label className="flex min-h-10 cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" name="welcome" defaultChecked className="mt-0.5 size-5 accent-ana" />
        <span><span className="font-medium">Hoş geldiniz e-postası gönder</span><span className="block text-soluk">Giriş ID ve 48 saat geçerli şifre belirleme bağlantısı içerir.</span></span>
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Oluşturuluyor…" : "Müşteri oluştur"}</Button>
    </form>
  );
}

export function EditCustomerForm({ customerId, initial }: { customerId: string; initial: CustomerValues }) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(updateCustomerAction.bind(null, customerId), {});
  return (
    <form action={action} className="space-y-5">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      {state.saved && !pending && <Notice tone="good">Değişiklikler kaydedildi.</Notice>}
      <Fields values={state.values ?? initial} errors={state.fields} isNew={false} />
      <Button type="submit" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</Button>
    </form>
  );
}
