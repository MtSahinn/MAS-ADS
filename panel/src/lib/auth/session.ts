import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { SessionUser } from "@/lib/contracts";
import { canAccessCustomer, deleteSession, findSessionUser, issueSession } from "./session-store";

export { revokeUserSessions } from "./session-store";

const COOKIE = "oturum";
const cookieOptions = () => ({
  httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/",
});

export const homePath = (user: Pick<SessionUser, "role">) => (user.role === "admin" ? "/admin" : "/panel");

/** Geçerli oturum yoksa null. İstek başına bir kez sorgulanır. */
export const getSession = cache(async (): Promise<SessionUser | null> =>
  findSessionUser((await cookies()).get(COOKIE)?.value));

/** Yeni oturum açar (şifre doğrulamadan sonra değiştiyse açmaz, false); tarayıcıdaki eski oturum varsa kapatır. Yalnızca server action / route handler içinde. */
export async function createSession(userId: string, verifiedHash: string): Promise<boolean> {
  const jar = await cookies();
  const old = jar.get(COOKIE)?.value;
  if (old) await deleteSession(old);
  const session = await issueSession(userId, verifiedHash);
  if (!session) return false;
  jar.set(COOKIE, session.token, { ...cookieOptions(), expires: session.expiresAt });
  return true;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await deleteSession(token);
  jar.set(COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

/** Şifre değiştirme sayfası içindir: zorunlu değişim bekleyen kullanıcıyı da kabul eder. */
export async function requireUserForPasswordChange(): Promise<SessionUser> {
  return (await getSession()) ?? redirect("/giris");
}

export async function requireUser(): Promise<SessionUser> {
  const user = await requireUserForPasswordChange();
  if (user.mustChangePassword) redirect("/sifre-degistir");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}

export async function requireCustomerAccess(customerId: string): Promise<SessionUser> {
  const user = await requireUser();
  if (!canAccessCustomer(user, customerId)) notFound();
  return user;
}
