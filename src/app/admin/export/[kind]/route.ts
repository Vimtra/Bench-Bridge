import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";

type Row = Record<string, unknown>;
type Col = [header: string, get: (r: Row) => unknown];

const KINDS = ["candidates", "jobs", "submissions", "placements"] as const;
type Kind = (typeof KINDS)[number];

const name = (o: unknown) => (o as { full_name?: string } | null)?.full_name ?? "";
const nested = (o: unknown, ...path: string[]) =>
  path.reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Row)[k] : undefined), o);

const QUERIES: Record<Kind, { select: string; cols: Col[] }> = {
  candidates: {
    select:
      "id, first_name, last_name, email, phone, linkedin_url, location, willing_to_relocate, visa, work_types, experience_years, primary_skill, skills, expected_rate, available_from, source, created_at, owner:profiles!candidates_owner_id_fkey(full_name)",
    cols: [
      ["ID", (r) => r.id],
      ["First name", (r) => r.first_name],
      ["Last name", (r) => r.last_name],
      ["Email", (r) => r.email],
      ["Phone", (r) => r.phone],
      ["LinkedIn", (r) => r.linkedin_url],
      ["Location", (r) => r.location],
      ["Relocate", (r) => (r.willing_to_relocate ? "Y" : "N")],
      ["Visa", (r) => r.visa],
      ["Work types", (r) => r.work_types],
      ["Experience (yrs)", (r) => r.experience_years],
      ["Primary skill", (r) => r.primary_skill],
      ["Skills", (r) => r.skills],
      ["Expected rate", (r) => r.expected_rate],
      ["Available from", (r) => r.available_from],
      ["Owner", (r) => name(r.owner) || "Unclaimed"],
      ["Source", (r) => r.source],
      ["Created", (r) => r.created_at],
    ],
  },
  jobs: {
    select:
      "id, title, end_client, skills, experience_min, location, work_mode, employment_types, visa_allowed, duration, positions, max_bill_rate, candidate_pay_rate, contact_email, status, filled_at, created_at, vendor_companies(name)",
    cols: [
      ["ID", (r) => r.id],
      ["Title", (r) => r.title],
      ["Vendor", (r) => nested(r, "vendor_companies", "name")],
      ["End client", (r) => r.end_client],
      ["Skills", (r) => r.skills],
      ["Min experience", (r) => r.experience_min],
      ["Location", (r) => r.location],
      ["Work mode", (r) => r.work_mode],
      ["Employment types", (r) => r.employment_types],
      ["Visa allowed", (r) => r.visa_allowed],
      ["Duration", (r) => r.duration],
      ["Positions", (r) => r.positions],
      ["Max bill rate", (r) => r.max_bill_rate],
      ["Candidate pay rate", (r) => r.candidate_pay_rate],
      ["Contact email", (r) => r.contact_email],
      ["Status", (r) => r.status],
      ["Filled at", (r) => r.filled_at],
      ["Created", (r) => r.created_at],
    ],
  },
  submissions: {
    select:
      "id, status, rtr_status, rtr_at, pay_rate, bill_rate, margin, dup_override_reason, submitted_at, created_at, candidates(first_name, last_name, email), jobs(title, end_client, vendor_companies(name)), recruiter:profiles!submissions_recruiter_id_fkey(full_name)",
    cols: [
      ["ID", (r) => r.id],
      ["Candidate", (r) => `${nested(r, "candidates", "first_name") ?? ""} ${nested(r, "candidates", "last_name") ?? ""}`.trim()],
      ["Candidate email", (r) => nested(r, "candidates", "email")],
      ["Job", (r) => nested(r, "jobs", "title")],
      ["Vendor", (r) => nested(r, "jobs", "vendor_companies", "name")],
      ["End client", (r) => nested(r, "jobs", "end_client")],
      ["Recruiter", (r) => name(r.recruiter)],
      ["Pay rate", (r) => r.pay_rate],
      ["Bill rate", (r) => r.bill_rate],
      ["Margin", (r) => r.margin],
      ["Status", (r) => r.status],
      ["RTR", (r) => r.rtr_status],
      ["RTR at", (r) => r.rtr_at],
      ["Duplicate override reason", (r) => r.dup_override_reason],
      ["Submitted at", (r) => r.submitted_at],
      ["Created", (r) => r.created_at],
    ],
  },
  placements: {
    select:
      "id, start_date, end_date, pay_rate, bill_rate, margin, created_at, submissions(candidates(first_name, last_name), jobs(title, end_client, vendor_companies(name)), recruiter:profiles!submissions_recruiter_id_fkey(full_name))",
    cols: [
      ["ID", (r) => r.id],
      ["Candidate", (r) => `${nested(r, "submissions", "candidates", "first_name") ?? ""} ${nested(r, "submissions", "candidates", "last_name") ?? ""}`.trim()],
      ["Job", (r) => nested(r, "submissions", "jobs", "title")],
      ["Vendor", (r) => nested(r, "submissions", "jobs", "vendor_companies", "name")],
      ["End client", (r) => nested(r, "submissions", "jobs", "end_client")],
      ["Recruiter", (r) => name(nested(r, "submissions", "recruiter"))],
      ["Start date", (r) => r.start_date],
      ["End date", (r) => r.end_date],
      ["Pay rate", (r) => r.pay_rate],
      ["Bill rate", (r) => r.bill_rate],
      ["Margin", (r) => r.margin],
      ["Created", (r) => r.created_at],
    ],
  },
};

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = Array.isArray(v) ? v.join("; ") : String(v);
  // keep spreadsheets from evaluating user-entered text as formulas
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const me = await requireRole("admin");
  const { kind } = await params;
  if (!KINDS.includes(kind as Kind)) return new NextResponse("Unknown export", { status: 404 });
  const { select, cols } = QUERIES[kind as Kind];

  const supabase = await createClient(); // admin RLS sees everything
  const { data, error } = await supabase.from(kind).select(select).order("created_at", { ascending: false }).limit(50000);
  if (error) {
    console.error("export failed", kind, error.message);
    return new NextResponse("Export failed", { status: 500 });
  }
  const lines = [cols.map(([h]) => cell(h)).join(",")];
  for (const r of (data ?? []) as unknown as Row[]) lines.push(cols.map(([, get]) => cell(get(r))).join(","));

  await logActivity(me.id, "export.downloaded", kind, null, { rows: data?.length ?? 0 });
  const stamp = new Date().toISOString().slice(0, 10);
  // BOM so Excel opens UTF-8 correctly
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="benchbridge-${kind}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
