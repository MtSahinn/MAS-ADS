import { eq } from "drizzle-orm";
import { issueSession } from "@/lib/auth/session-store";
import { getDb, t } from "@/lib/db";

/** Kullanıcının o anki şifresiyle oturum açar. */
export async function openSession(userId: string) {
  const db = await getDb();
  const [u] = await db.select({ hash: t.users.passwordHash }).from(t.users).where(eq(t.users.id, userId));
  return (await issueSession(userId, u!.hash))!;
}
