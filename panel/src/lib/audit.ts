import "server-only";
import { getDb, t } from "@/lib/db";

export type AuditEntry = {
  userId: string | null;
  customerId?: string | null;
  /** alan.eylem biçiminde: "auth.login", "campaign.pause", "customer.create" */
  action: string;
  target?: string;
  /** Şifre, token veya e-posta içeriği KOYMAYIN. */
  details?: Record<string, unknown>;
  success?: boolean;
};

export async function audit(e: AuditEntry): Promise<void> {
  const db = await getDb();
  await db.insert(t.auditLog).values({ ...e, customerId: e.customerId ?? null });
}
