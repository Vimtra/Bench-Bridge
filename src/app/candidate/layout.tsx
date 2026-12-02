import { requireRole } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function CandidateLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("candidate");
  return <AppShell user={user}>{children}</AppShell>;
}
