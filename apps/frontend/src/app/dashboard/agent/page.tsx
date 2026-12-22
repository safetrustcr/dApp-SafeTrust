import type { Metadata } from "next";
import { AgentActivityView } from "@/features/agent-payments/components/AgentActivityView";
import { DEMO_AGENT_ACTIVITY } from "@/features/agent-payments/data/demo";

export const metadata: Metadata = {
  title: "Assistant activity",
  description:
    "What the SafeTrust travel assistant has paid, and what is waiting on your approval.",
};

/**
 * Agent payments activity screen. The data source is the demo fixture until
 * the agent service is deployed, which is why every screen carries the demo
 * badge.
 */
export default function AgentActivityPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:py-8">
      <AgentActivityView activity={DEMO_AGENT_ACTIVITY} />
    </main>
  );
}
