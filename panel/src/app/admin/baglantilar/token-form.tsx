"use client";

import { useState } from "react";
import { Field } from "@/components/ui";
import { Select } from "@/components/ui/select";
import { ActionForm } from "./action-form";
import { addToken } from "./actions";
import { isTokenPlatform, type TokenPlatform } from "./token-platforms";

const FORM: Record<TokenPlatform, { option: string; field: string; name: string; help: string }> = {
  linkedin: {
    option: "LinkedIn Ads", field: "Erişim token'ı", name: "Örnek: Şirket LinkedIn hesabı",
    help: "LinkedIn Developers'ta şirket sayfanıza bağlı bir uygulama açıp “Advertising API” ürününe başvurun; onayı LinkedIn verir. Onaydan sonra uygulamanın token üreticisinde r_ads ve r_ads_reporting izinleriyle token oluşturun. Token 60 gün geçerlidir, sonra yenisini eklemeniz gerekir.",
  },
  ai: {
    option: "AI Ads (ChatGPT)", field: "API anahtarı", name: "Örnek: Şirket ChatGPT Ads",
    help: "Anahtarı ChatGPT Ads Manager'da Settings sayfasında oluşturun. Her anahtar tek bir reklam hesabına aittir; başka hesap için ayrı anahtar ekleyin.",
  },
  meta: {
    option: "Meta Ads (sistem kullanıcısı)", field: "Erişim token'ı", name: "Örnek: Ajans Business Manager",
    help: "Business Manager'da sistem kullanıcısı için süresiz token oluşturun; kişisel girişin aksine yaklaşık 60 günde bir yenilenmez. Token, META_APP_ID ile aynı uygulamaya ait olmalıdır.",
  },
};

export function TokenForm({ initial }: { initial: TokenPlatform }) {
  const [platform, setPlatform] = useState(initial);
  const f = FORM[platform];
  return (
    <ActionForm action={addToken} submit="Doğrula ve kaydet" pendingText="Doğrulanıyor…" className="space-y-4">
      <div>
        <label htmlFor="token-platform" className="mb-1.5 block text-sm font-medium">Platform</label>
        <Select id="token-platform" name="platform" label="Platform" value={platform} onChange={(v) => { if (isTokenPlatform(v)) setPlatform(v); }}
          options={(Object.keys(FORM) as TokenPlatform[]).map((value) => ({ value, label: FORM[value].option }))} className="w-full" />
      </div>
      <p className="text-sm text-soluk">{f.help}</p>
      <Field id="token-ad" name="label" label="Bağlantı adı" placeholder={f.name} required maxLength={80} autoComplete="off" />
      {/* Platform değişince alan sıfırlanır: bir platformun token'ı diğerine gönderilmesin. new-password: tarayıcı kayıtlı ID ve şifreyi doldurmasın. */}
      <Field key={platform} id="token-deger" name="token" label={f.field} type="password" autoComplete="new-password" required hint="Kaydedilmeden önce platformda denenir. Şifreli saklanır ve bir daha gösterilmez." />
    </ActionForm>
  );
}
