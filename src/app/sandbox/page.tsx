import type { Metadata } from "next";
import { Sandbox } from "@/components/sandbox/Sandbox";

export const metadata: Metadata = {
  title: "Sandbox",
  description: "Describe a society event or paste a committee chat and see every union deadline it triggers. No account needed.",
};

// Example events use dates relative to today.
export const dynamic = "force-dynamic";

export default function SandboxPage() {
  return <Sandbox today={new Date().toISOString().slice(0, 10)} />;
}
