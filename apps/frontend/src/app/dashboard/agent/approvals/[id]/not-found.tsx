import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { APPROVALS_PATH } from "@/features/agent-payments/components/AgentActivityView";

/**
 * Rendered for an approval id that is not in the demo fixtures (see the
 * `notFound()` call in page.tsx). Kept next to the route so the rest of the
 * dashboard keeps its own not-found handling.
 */
export default function ApprovalNotFound() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        404
      </p>
      <h1 className="mt-1 text-xl font-semibold">Approval not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        There is no approval request at this address. It may have already been
        handled, or the link may belong to a different account.
      </p>
      <Link
        href={APPROVALS_PATH}
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to approvals
      </Link>
    </main>
  );
}
