import type { Metadata } from "next";
import { Prose } from "@/components/site/Prose";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What Society OS stores, what it sends to an AI provider and how to keep personal data out of plans.",
};

export default function PrivacyPage() {
  return (
    <Prose title="Privacy notice" updated="23 December 2026">
      <p>
        Society OS helps student society committees prepare union paperwork. It is designed to work with facts about
        events, not information about people.
      </p>

      <h2>Sandbox plans are public</h2>
      <p>
        A plan made in the sandbox gets a link that anyone can open. Do not enter names, student numbers, phone
        numbers, medical details or emergency contacts. If you paste a group chat, speaker names at the start of each
        line are removed before the text is processed, but names inside messages are not reliably detected, so remove
        them first.
      </p>

      <h2>What we store</h2>
      <ul>
        <li>The confirmed plan: event facts, risk items, budget lines and FAQ answers.</li>
        <li>The text you typed or pasted is used to build the draft and is not stored.</li>
        <li>Edits you make to a sandbox plan afterwards are kept in your own browser only.</li>
        <li>
          For abuse prevention, a keyed hash of your network address with a request count. The address itself is not
          stored.
        </li>
        <li>For AI calls: provider, model, duration and token count. No prompt or reply text.</li>
      </ul>

      <h2>AI processing</h2>
      <p>
        When a live AI provider is configured, your description or pasted chat is sent to it to extract event facts,
        and member questions are sent with the confirmed event details to phrase an answer. Deadlines, thresholds and
        payment routes are calculated by fixed rules in our own code and are never decided by AI.
      </p>

      <h2>Risk assessments at Exeter</h2>
      <p>
        The Students&rsquo; Guild may share risk assessments with Estate Patrol, healthcare providers or the police.
        Keep personal data out of anything you prepare here and plan to submit.
      </p>

      <h2>Your choices</h2>
      <p>
        To have a sandbox plan removed, contact the operator of this deployment with its link. Clearing your browser
        storage removes local edits.
      </p>
    </Prose>
  );
}
