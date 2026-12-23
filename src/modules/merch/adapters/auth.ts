/**
 * Auth seam for the admin ops dashboard. The host app has no user accounts, so the default is a
 * shared passcode with a signed, httpOnly session cookie. Replace with Supabase Auth / Clerk / the
 * host's session by implementing AuthAdapter.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { isProd, merchConfig } from "../config";

export interface AdminUser { id: string; role: "admin" }
export interface AuthAdapter {
  configured(): boolean;
  getAdmin(): Promise<AdminUser | null>;
  signIn(passcode: string): Promise<boolean>;
  signOut(): Promise<void>;
}

const COOKIE = "merch_admin";
const TTL_MS = 12 * 60 * 60 * 1000;

const secret = () => merchConfig.sessionSecret() || createHash("sha256").update(`merch-session:${merchConfig.adminPasscode()}`).digest("hex");
const sign = (exp: number) => createHmac("sha256", secret()).update(`merch-admin.${exp}`).digest("hex");
const equal = (a: string, b: string) => {
  const ab = createHash("sha256").update(a).digest();
  const bb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ab, bb);
};

export function verifySessionValue(value: string | undefined, now = Date.now()): boolean {
  if (!value || !merchConfig.adminPasscode()) return false;
  const [expRaw, mac] = value.split(".");
  const exp = Number(expRaw);
  return Number.isFinite(exp) && exp > now && !!mac && equal(mac, sign(exp));
}

export const passcodeAuth: AuthAdapter = {
  configured: () => !!merchConfig.adminPasscode(),
  async getAdmin() {
    return verifySessionValue((await cookies()).get(COOKIE)?.value) ? { id: "admin", role: "admin" } : null;
  },
  async signIn(passcode) {
    const expected = merchConfig.adminPasscode();
    if (!expected || !equal(passcode, expected)) return false;
    const exp = Date.now() + TTL_MS;
    (await cookies()).set(COOKIE, `${exp}.${sign(exp)}`, { httpOnly: true, sameSite: "lax", secure: isProd() && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(merchConfig.baseUrl()), path: "/", maxAge: TTL_MS / 1000 });
    return true;
  },
  async signOut() {
    (await cookies()).delete(COOKIE);
  },
};
