import { UserCheck } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatRate } from "@/lib/constants";
import { inputClass } from "@/lib/styles";
import { EmptyState, PageHeader } from "@/components/AppShell";
import { Tags } from "@/components/JobBadges";
import { SubmitButton } from "@/components/ui";
import { assignUnclaimed } from "./actions";

type Unclaimed = {
  id: string;
  primary_skill: string | null;
  skills: string[];
  experience_years: number | null;
  visa: string | null;
  location: string | null;
  willing_to_relocate: boolean;
  work_types: string[];
  available_from: string | null;
  expected_rate: number | null;
  has_resume: boolean;
  created_at: string;
  applied_job_titles: string[];
  last_applied_at: string | null;
};

type Person = { id: string; full_name: string; role: string };

const ERRORS: Record<string, string> = {
  taken: "That candidate was already assigned by someone else.",
  pick: "Choose who to assign the candidate to.",
  invalid: "That person can't receive candidates (they must be an active recruiter or manager).",
};

/** Unclaimed candidates (masked) with "Claim for me" and "Assign to…". Managers and admins only. */
export async function UnclaimedQueue({
  viewer,
  searchParams,
}: {
  viewer: CurrentUser;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const supabase = await createClient();
  const [{ data }, { data: people }] = await Promise.all([
    supabase.from("unclaimed_candidates").select("*").order("created_at", { ascending: false }).limit(500).returns<Unclaimed[]>(),
    supabase
      .from("profiles")
      .select("id, full_name, role")
      .in("role", ["manager", "recruiter"])
      .eq("status", "active")
      .order("full_name")
      .returns<Person[]>(),
  ]);
  const rows = (data ?? []).sort(
    (a, b) => +new Date(b.last_applied_at ?? b.created_at) - +new Date(a.last_applied_at ?? a.created_at),
  );
  const isManager = viewer.role === "manager";
  const team = (people ?? []).filter((p) => p.id !== viewer.id);
  const error = typeof searchParams.error === "string" ? ERRORS[searchParams.error] : undefined;
  const assigned = typeof searchParams.assigned === "string" ? searchParams.assigned : undefined;

  return (
    <>
      <PageHeader
        title="Unclaimed queue"
        description={`New candidates no one owns yet. Only bench sales managers and admins see this list. ${
          isManager ? "Claim a candidate for yourself or assign them to a recruiter." : "Assign each candidate to a recruiter or manager."
        } Names and contact details unlock for the owner.`}
      />
      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {assigned && (
        <p className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          Assigned to {assigned}. They&apos;ve been notified.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState title="The queue is empty">New candidate sign-ups and applications will show up here.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <li key={c.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1.5 text-sm">
                  <p className="font-semibold text-gray-900">
                    {c.primary_skill || "Candidate"}
                    {c.experience_years != null && <span className="font-normal text-gray-500"> · {c.experience_years} yrs</span>}
                  </p>
                  <p className="text-gray-600">
                    {[
                      c.visa,
                      c.location,
                      c.willing_to_relocate ? "open to relocate" : null,
                      c.work_types.join("/") || null,
                      c.expected_rate ? `expects ${formatRate(c.expected_rate)}` : null,
                      c.available_from ? `available ${new Date(c.available_from).toLocaleDateString()}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Profile not filled in yet"}
                  </p>
                  <Tags items={c.skills.slice(0, 15)} empty="No skills listed" />
                  {c.applied_job_titles.length > 0 && (
                    <p className="text-gray-600">
                      Applied to: <span className="text-gray-900">{c.applied_job_titles.join(", ")}</span>
                    </p>
                  )}
                  <p className="text-xs text-gray-400">
                    {c.has_resume ? "Resume on file" : "No resume yet"} · joined {new Date(c.created_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2 sm:w-72">
                  {isManager && (
                    <form action={assignUnclaimed}>
                      <input type="hidden" name="candidate_id" value={c.id} />
                      <input type="hidden" name="owner_id" value="self" />
                      <SubmitButton pendingText="Claiming…">
                        <UserCheck className="h-4 w-4" aria-hidden /> Claim for me
                      </SubmitButton>
                    </form>
                  )}
                  <form action={assignUnclaimed} className="flex gap-2">
                    <input type="hidden" name="candidate_id" value={c.id} />
                    <select name="owner_id" required defaultValue="" className={`${inputClass} py-1.5`} aria-label="Assign to">
                      <option value="" disabled>
                        Assign to…
                      </option>
                      {team.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name || "(no name)"}
                          {p.role === "manager" ? " (manager)" : ""}
                        </option>
                      ))}
                    </select>
                    <SubmitButton variant="secondary" pendingText="…">
                      Assign
                    </SubmitButton>
                  </form>
                  {team.length === 0 && <p className="text-xs text-gray-500">No other recruiters yet. Add them in Admin → Users.</p>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
