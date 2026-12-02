import { requireRole } from "@/lib/auth";
import { UnclaimedQueue } from "@/components/unclaimed/UnclaimedQueue";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminUnclaimedPage({ searchParams }: Props) {
  const user = await requireRole("admin");
  return <UnclaimedQueue viewer={user} searchParams={await searchParams} />;
}
