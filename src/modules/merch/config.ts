/**
 * Single place the merch module reads environment and branding from.
 * Standalone extraction: change BRAND and point the env vars at the new project.
 */
import { DEFAULT_TAX, type TaxAssumptions } from "./domain/ledger";

const env = (name: string, ...legacy: string[]): string => {
  for (const n of [name, ...legacy]) {
    const v = process.env[n]?.trim();
    if (v) return v;
  }
  return "";
};

export const BRAND = {
  name: "Merch Studio",
  tagline: "Design society merch in 3D, fill the batch together, made in Sialkot.",
  merchantOfRecord: env("MERCH_MERCHANT_NAME") || "Merch Studio Ltd (UK)",
  supportEmail: env("MERCH_SUPPORT_EMAIL") || "merch@example.com",
};

export const isProd = () => process.env.NODE_ENV === "production";
const flag = (name: string) => env(name).toLowerCase() === "true";
const num = (name: string, fallback: number) => {
  const v = Number(env(name));
  return env(name) && Number.isFinite(v) ? v : fallback;
};

export const merchConfig = {
  supabase: () => ({ url: env("SUPABASE_URL"), serviceKey: env("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY") }),
  /** In production the in-memory store is refused unless explicitly allowed (CI / preview smoke tests). */
  allowMemoryStore: () => !isProd() || flag("MERCH_ALLOW_MEMORY_STORE"),
  stripe: () => ({ secretKey: env("STRIPE_SECRET_KEY"), webhookSecret: env("STRIPE_WEBHOOK_SECRET") }),
  mockPayments: () => flag("MOCK_PAYMENTS") || (!isProd() && !env("STRIPE_SECRET_KEY")),
  adminPasscode: () => env("MERCH_ADMIN_PASSCODE") || (isProd() ? "" : "merch-dev"),
  sessionSecret: () => env("MERCH_SESSION_SECRET"),
  baseUrl: () => (env("MERCH_BASE_URL", "WEB_APP_URL") || "http://localhost:3000").replace(/\/$/, ""),
  storageBucket: () => env("MERCH_STORAGE_BUCKET") || "merch-artwork",
  supplierLinkDays: () => num("MERCH_SUPPLIER_LINK_DAYS", 60),
  moqLimits: () => ({ min: num("MERCH_MOQ_MIN", 20), max: num("MERCH_MOQ_MAX", 50) }),
  tax: (): TaxAssumptions => ({
    dutyBps: num("MERCH_DUTY_BPS", DEFAULT_TAX.dutyBps),
    importVatBps: num("MERCH_IMPORT_VAT_BPS", DEFAULT_TAX.importVatBps),
    stripeFeeBps: num("MERCH_STRIPE_FEE_BPS", DEFAULT_TAX.stripeFeeBps),
    stripeFeeFixedPence: num("MERCH_STRIPE_FEE_FIXED_PENCE", DEFAULT_TAX.stripeFeeFixedPence),
    usdToGbp: num("MERCH_USD_TO_GBP", DEFAULT_TAX.usdToGbp),
  }),
};
