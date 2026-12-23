/**
 * The only places the merch module touches the host app. To extract the module, keep this file and
 * swap any adapter with setMerchAdapters() (or edit the defaults).
 */
import { passcodeAuth, type AuthAdapter } from "./auth";
import { noopComplianceExportHook, type ComplianceExportHook } from "./compliance";
import { outboxEmail, type EmailAdapter } from "./email";
import { defaultPayments, type PaymentsAdapter } from "./payments";
import { defaultStorage, type StorageAdapter } from "./storage";
import { manualDispatch, type SupplierDispatchAdapter } from "./supplierDispatch";

export interface MerchAdapters {
  auth: AuthAdapter;
  payments: () => PaymentsAdapter;
  email: EmailAdapter;
  storage: () => StorageAdapter;
  supplierDispatch: SupplierDispatchAdapter;
  complianceExportHook: ComplianceExportHook;
}

const g = globalThis as unknown as { __merchAdapters?: Partial<MerchAdapters> };

export function setMerchAdapters(overrides: Partial<MerchAdapters>): void {
  g.__merchAdapters = { ...g.__merchAdapters, ...overrides };
}

export function adapters(): MerchAdapters {
  return {
    auth: passcodeAuth,
    payments: defaultPayments,
    email: outboxEmail,
    storage: defaultStorage,
    supplierDispatch: manualDispatch,
    complianceExportHook: noopComplianceExportHook,
    ...g.__merchAdapters,
  };
}
