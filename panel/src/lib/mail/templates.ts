import "server-only";
import { APP_NAME } from "@/lib/env";
import type { Mail } from "./index";

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Block = string | { label?: string; button: string; href: string };

/** Metin ve HTML sürümü aynı bloklardan üretilir; bütün metinler burada kaçışlanır. */
function build(subject: string, blocks: Block[]): Mail {
  const html = blocks.map((b) => typeof b === "string"
    ? `<p style="margin:0 0 16px">${escapeHtml(b)}</p>`
    : `${b.label ? `<p style="margin:0 0 8px"><strong>${escapeHtml(b.label)}</strong></p>` : ""}<p style="margin:0 0 20px"><a href="${escapeHtml(b.href)}" style="display:inline-block;background:#0b6b5d;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px">${escapeHtml(b.button)}</a></p>`).join("\n");
  const text = blocks.map((b) => typeof b === "string" ? b : `${b.label ? `${b.label}\n` : ""}${b.button}: ${b.href}`).join("\n\n");
  return {
    subject,
    text: `${text}\n\n${APP_NAME}`,
    html: `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f3f5f4;color:#14231f;font:16px/1.5 Arial,Helvetica,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dbe2df;border-radius:10px;padding:28px">
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(subject)}</h1>
${html}
<p style="margin:24px 0 0;color:#5b6b66;font-size:13px">${escapeHtml(APP_NAME)}</p>
</div></body></html>`,
  };
}

export const passwordResetMail = (items: { loginId: string; link: string }[], minutes: number) => build("Şifre sıfırlama", [
  items.length > 1 ? "Bu e-posta adresine bağlı hesaplar için şifre sıfırlama istendi. Her hesabın bağlantısı ayrıdır." : "Hesabınız için şifre sıfırlama istendi.",
  ...items.map((i) => ({ label: `Giriş ID: ${i.loginId}`, button: "Yeni şifre belirle", href: i.link })),
  `Bağlantı ${minutes} dakika geçerlidir ve bir kez kullanılabilir.`,
  "Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın; şifreniz değişmez.",
]);

export const passwordChangedMail = (p: { loginId: string; resetUrl: string }) => build("Şifreniz değişti", [
  `${p.loginId} ID'li hesabınızın şifresi değiştirildi ve diğer oturumlar kapatıldı.`,
  "Bu değişikliği siz yapmadıysanız hemen yeni şifre belirleyin ve hesap yöneticinize haber verin.",
  { button: "Şifremi sıfırla", href: p.resetUrl },
]);

export const welcomeMail = (p: { name: string; loginId: string; link: string; loginUrl: string; hours: number }) => build(`${APP_NAME} hesabınız açıldı`, [
  `Merhaba ${p.name},`,
  "Reklam hesaplarınızın sonuçlarını panelden izleyebilirsiniz.",
  { label: `Giriş ID: ${p.loginId}`, button: "Şifremi belirle", href: p.link },
  `Bağlantı ${p.hours} saat geçerlidir ve bir kez kullanılabilir. Süresi dolarsa giriş sayfasındaki "Şifremi unuttum" adımını kullanın.`,
  `Giriş sayfası: ${p.loginUrl}`,
]);
