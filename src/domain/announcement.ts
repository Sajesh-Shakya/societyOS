import type { PlanContent } from "./event";
import { formatGbp } from "./money";
import { formatLongDate } from "./rules/presets";

/** WhatsApp-ready announcement built from confirmed facts only. `*bold*` is WhatsApp formatting. */
export function buildAnnouncement(content: PlanContent, faqUrl?: string): string {
  const { facts } = content;
  const ticket = content.budgetItems.find((i) => i.kind === "income" && i.isTicket)?.amountGbp ?? facts.ticketPriceGbp;
  const lines = [`*${facts.title}*`, ""];
  lines.push(`When: ${facts.eventDate ? formatLongDate(facts.eventDate) : "date to be confirmed"}`);
  if (facts.location) lines.push(`Where: ${facts.location}`);
  if (facts.isTicketed || ticket > 0) {
    lines.push(`Cost: ${ticket > 0 ? `${formatGbp(ticket)} per person` : "price to be confirmed"}`);
  } else {
    lines.push("Cost: free for members");
  }
  lines.push(`Places: about ${facts.headcount}`);
  if (facts.summary) lines.push("", facts.summary);
  lines.push("", faqUrl ? `Questions? The FAQ has the confirmed details: ${faqUrl}` : "Questions? Reply here and the committee will confirm.");
  return lines.join("\n");
}
