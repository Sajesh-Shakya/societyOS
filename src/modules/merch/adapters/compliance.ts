/**
 * Optional hook for a host app that wants merch spend in its own compliance/budget workflow.
 * The merch module never imports host compliance code; the host registers a function here instead.
 */
export interface ComplianceExport {
  campaignSlug: string;
  societyName: string;
  title: string;
  units: number;
  grossCollectedPence: number;
  supplierCostPence: number;
  flags: string[];
}
export type ComplianceExportHook = (summary: ComplianceExport) => Promise<void>;

export const noopComplianceExportHook: ComplianceExportHook = async () => {};
