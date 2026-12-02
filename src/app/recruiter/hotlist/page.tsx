import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/AppShell";
import { HotlistBuilder, type HotlistCandidate } from "./HotlistBuilder";

export default async function HotlistPage() {
  const user = await requireRole("recruiter");
  const supabase = await createClient();
  // RLS: only this recruiter's own bench. Names/contacts are NOT selected: the hotlist never includes them.
  const [{ data }, settings] = await Promise.all([
    supabase
      .from("candidates")
      .select("id, primary_skill, skills, experience_years, visa, location, willing_to_relocate, work_types, expected_rate, available_from")
      .order("updated_at", { ascending: false })
      .limit(1000),
    getSettings(),
  ]);

  return (
    <>
      <PageHeader
        title="Hotlist generator"
        description="Pick candidates from your bench. The hotlist never includes names or contact details."
      />
      <HotlistBuilder
        candidates={(data ?? []) as HotlistCandidate[]}
        company={settings.company_name}
        signature={`${user.fullName}\n${settings.company_name}\n${user.email}${user.phone ? `\n${user.phone}` : ""}`}
      />
    </>
  );
}
