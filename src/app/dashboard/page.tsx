import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ROLE_HOME } from "@/lib/roles";
import { applyPath, getPendingApply } from "@/lib/pending-apply";

// Sends each signed-in user to their own role's home.
export default async function DashboardRedirect() {
  const user = await requireUser();
  // A candidate who started applying from a shared job link continues that pipeline
  // (e.g. after verifying their email or signing in from the plain login page).
  if (user.role === "candidate") {
    const pending = await getPendingApply();
    if (pending) redirect(applyPath(pending));
  }
  redirect(ROLE_HOME[user.role]);
}
