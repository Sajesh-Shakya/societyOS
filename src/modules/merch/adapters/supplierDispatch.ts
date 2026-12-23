/**
 * How a production brief reaches the factory. Sialkot small-batch suppliers run on WhatsApp and
 * email, so the default hands back ready-to-send links. An EDI/REST supplier implements the same interface.
 */
export interface DispatchRequest {
  supplierLabel: string;
  portalUrl: string;
  whatsappText: string;
  emailSubject: string;
  emailBody: string;
}
export interface DispatchResult { channel: string; links: { label: string; href: string }[]; delivered: boolean }
export interface SupplierDispatchAdapter { dispatch(req: DispatchRequest): Promise<DispatchResult> }

export const manualDispatch: SupplierDispatchAdapter = {
  async dispatch(req) {
    return {
      channel: "whatsapp+email",
      delivered: false,
      links: [
        { label: "Open in WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(req.whatsappText)}` },
        { label: "Open in email", href: `mailto:?subject=${encodeURIComponent(req.emailSubject)}&body=${encodeURIComponent(req.emailBody)}` },
      ],
    };
  },
};
