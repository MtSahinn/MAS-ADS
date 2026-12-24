import "server-only";
import { cookies, headers } from "next/headers";
import { DEVICE_DAYS, deviceCookieName, makeDeviceValue } from "./device";
import { clientIp } from "./rate-limit";

export const requestIp = async () => clientIp((await headers()).get("x-forwarded-for"));

export async function rememberDevice(loginId: string): Promise<void> {
  const value = makeDeviceValue(loginId);
  if (!value) return;
  (await cookies()).set(deviceCookieName(loginId), value, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DEVICE_DAYS * 86_400,
  });
}
