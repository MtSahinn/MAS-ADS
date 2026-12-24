"use server";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { destroySession, getSession } from "./session";

/** Oturumu kapatır. Yalnızca POST ile (form action) çalışır: <form action={logoutAction}> */
export async function logoutAction(): Promise<void> {
  const user = await getSession();
  await destroySession();
  if (user) await audit({ userId: user.id, customerId: user.customerId, action: "auth.logout" });
  redirect("/giris");
}
