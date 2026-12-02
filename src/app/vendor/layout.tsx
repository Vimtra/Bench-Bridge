import { requireRole } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("vendor");
  return <AppShell user={user}>{children}</AppShell>;
}
