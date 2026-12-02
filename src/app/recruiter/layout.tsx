import { requireRole } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function RecruiterLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("recruiter");
  return <AppShell user={user}>{children}</AppShell>;
}
