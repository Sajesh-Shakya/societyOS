import type { Metadata } from "next";
import { Prose } from "@/components/site/Prose";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "Society OS prepares paperwork. Your union's published rules and decisions always take precedence.",
};

export default function TermsPage() {
  return (
    <Prose title="Terms of use" updated="23 December 2026">
      <p>By using Society OS you agree to these terms.</p>

      <h2>Guidance, not approval</h2>
      <p>
        Society OS prepares deadlines, drafts and checklists from published union guidance. It is not affiliated with
        Imperial College Union, the University of Exeter Students&rsquo; Guild or the Athletic Union, and it cannot
        approve an event. Your union&rsquo;s own rules and staff decisions always take precedence.
      </p>
      <ul>
        <li>Rules marked &ldquo;Verified rule&rdquo; cite a union source and were checked when the rulebook was last updated.</li>
        <li>Rules marked &ldquo;Confirm with your union&rdquo; are sensible defaults that you must check.</li>
        <li>Policies change. Check the linked source before relying on a deadline.</li>
      </ul>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Check every draft before submitting it to your union.</li>
        <li>A risk assessment is yours: review each hazard and control for your actual event.</li>
        <li>Do not enter personal data about other people into public sandbox plans.</li>
        <li>Do not attempt to disrupt the service or access data that is not yours.</li>
      </ul>

      <h2>No warranty</h2>
      <p>
        The service is provided as is. To the extent the law allows, the operator is not liable for missed deadlines,
        rejected submissions or losses arising from use of the service.
      </p>
    </Prose>
  );
}
