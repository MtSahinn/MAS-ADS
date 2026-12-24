"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { changeCampaignBudget, changeCampaignStatus, syncAccount } from "@/lib/ads/service";
import { requireAdmin, requireUser } from "@/lib/auth/session";
import type { ActionResult } from "@/lib/contracts";

const id = z.guid();
const INVALID: ActionResult = { ok: false, error: "Geçersiz istek. Sayfayı yenileyip tekrar deneyin." };

/** Yetki, bütçe tavanı ve canlı yazma kilidi reklam servisinde denetlenir; burası yalnızca oturumu ve biçimi denetler. */
async function run(work: () => Promise<ActionResult>): Promise<ActionResult> {
  let result: ActionResult;
  try { result = await work(); }
  catch (e) {
    console.error("Panel işlemi başarısız", e);
    return { ok: false, error: "İşlem tamamlanamadı. Biraz sonra tekrar deneyin." };
  }
  refresh();
  return result;
}

export async function setCampaignStatusAction(campaignId: string, status: "active" | "paused"): Promise<ActionResult> {
  const user = await requireUser();
  const input = z.object({ campaignId: id, status: z.enum(["active", "paused"]) }).safeParse({ campaignId, status });
  return input.success ? run(() => changeCampaignStatus(user, input.data.campaignId, input.data.status)) : INVALID;
}

export async function setCampaignBudgetAction(campaignId: string, dailyBudgetMicros: number): Promise<ActionResult> {
  const user = await requireUser();
  const input = z.object({ campaignId: id, dailyBudgetMicros: z.number().int().positive() }).safeParse({ campaignId, dailyBudgetMicros });
  return input.success ? run(() => changeCampaignBudget(user, input.data.campaignId, input.data.dailyBudgetMicros)) : INVALID;
}

export async function syncAccountAction(adAccountId: string): Promise<ActionResult> {
  await requireAdmin();
  const input = id.safeParse(adAccountId);
  return input.success ? run(() => syncAccount(input.data)) : INVALID;
}
