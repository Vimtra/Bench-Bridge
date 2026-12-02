import { requireRole } from "@/lib/auth";
import { UnclaimedQueue } from "@/components/unclaimed/UnclaimedQueue";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Bench sales managers only (recruiters are redirected to their dashboard).
export default async function ManagerUnclaimedPage({ searchParams }: Props) {
  const user = await requireRole("manager");
  return <UnclaimedQueue viewer={user} searchParams={await searchParams} />;
}
