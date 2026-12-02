import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StaffJobDetail } from "@/components/StaffJobDetail";
import { PayRateForm } from "../PayRateForm";

type Props = { params: Promise<{ id: string }> };

export default async function AdminJobPage({ params }: Props) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("jobs").select("candidate_pay_rate").eq("id", id).maybeSingle();
  return (
    <StaffJobDetail
      jobId={id}
      basePath="/admin/jobs"
      showSuggestions={false}
      editHref={`/admin/jobs/${id}/edit`}
      payRateSlot={data ? <PayRateForm jobId={id} value={data.candidate_pay_rate} /> : undefined}
    />
  );
}
