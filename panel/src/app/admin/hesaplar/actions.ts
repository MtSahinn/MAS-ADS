"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import type { ActionResult } from "@/lib/contracts";
import { syncSocialAccount } from "@/lib/social/service";

export async function syncSocialAccountAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  const input = z.guid().safeParse(id);
  if (!input.success) return { ok: false, error: "Geçersiz istek. Sayfayı yenileyip tekrar deneyin." };
  let result: ActionResult;
  try { result = await syncSocialAccount(input.data); }
  catch (e) {
    console.error("Paylaşım hesabı güncellenemedi", e instanceof Error ? e.name : "bilinmeyen");
    return { ok: false, error: "İşlem tamamlanamadı. Biraz sonra tekrar deneyin." };
  }
  refresh();
  return result;
}
