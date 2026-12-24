import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

export default async function Home() {
  const user = await getSession();
  redirect(!user ? "/giris" : user.role === "admin" ? "/admin" : "/panel");
}
