import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { APP_NAME } from "@/lib/env";

export type Mail = { subject: string; html: string; text: string };

/** true: SMTP ayarlı değil, mailler gönderilmez, yerel klasöre yazılır. */
export const mailIsLocal = () => !process.env.SMTP_HOST;

/** SMTP_HOST varsa gönderir; yoksa yerelde .data/outbox klasörüne yazar, canlıda hata verir. */
export async function sendMail({ to, subject, html, text }: Mail & { to: string }): Promise<void> {
  const host = process.env.SMTP_HOST;
  const production = process.env.NODE_ENV === "production";
  if (!host) {
    if (production) throw new Error("E-posta gönderilemiyor: SMTP_HOST tanımlı değil.");
    const dir = path.join(process.cwd(), ".data", "outbox");
    await mkdir(dir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}.html`;
    const head = `<!-- Kime: ${to.replace(/--|[<>]/g, "")} | Konu: ${subject.replace(/--|[<>]/g, "")} -->\n`;
    await writeFile(path.join(dir, name), head + html, "utf8");
    return;
  }
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  if (!from) throw new Error("E-posta gönderilemiyor: MAIL_FROM tanımlı değil.");
  const port = Number(process.env.SMTP_PORT) || 587;
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({
    host, port, secure: port === 465, requireTLS: production && port === 587,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  await transport.sendMail({
    from: from.includes("<") ? from : { name: APP_NAME, address: from },
    to: { name: "", address: to }, subject, html, text,
  });
}
