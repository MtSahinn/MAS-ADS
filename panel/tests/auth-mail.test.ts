import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { sendMail } from "@/lib/mail";

const mail = { to: "a@example.com", subject: "Şifre --> sıfırlama", html: "<p>içerik</p>", text: "içerik" };
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

test("SMTP yoksa yerelde dosyaya yazar, canlıda hata verir", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ads-mail-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("SMTP_HOST", "");
  await sendMail(mail);
  const box = path.join(dir, ".data", "outbox");
  const files = readdirSync(box);
  expect(files).toHaveLength(1);
  expect(readFileSync(path.join(box, files[0]!), "utf8")).toMatch(/^<!-- Kime: a@example\.com \| Konu: Şifre {2}sıfırlama -->\n<p>içerik/);
  vi.stubEnv("NODE_ENV", "production");
  await expect(sendMail(mail)).rejects.toThrow(/SMTP_HOST/);
  expect(readdirSync(box)).toHaveLength(1);
  rmSync(dir, { recursive: true, force: true });
});
