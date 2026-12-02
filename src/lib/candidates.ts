import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { EMPLOYMENT_TYPES, VISA_TYPES, parseList } from "@/lib/constants";

export type Candidate = {
  id: string;
  user_id: string | null;
  owner_id: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  location: string | null;
  willing_to_relocate: boolean;
  visa: string | null;
  work_types: string[];
  experience_years: number | null;
  primary_skill: string | null;
  skills: string[];
  expected_rate: number | null;
  available_from: string | null;
  summary: string | null;
  resume_path: string | null;
  source: "self" | "recruiter";
  claimed_at: string | null;
  created_at: string;
  updated_at: string;
};

export const fullName = (c: Pick<Candidate, "first_name" | "last_name">) =>
  `${c.first_name} ${c.last_name}`.trim() || "(no name)";

// ---------- form parsing ----------------------------------------------------
const optText = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(2000).nullable());
const optNum = (label: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number({ error: `${label} must be a number.` }).min(0, `${label} can't be negative.`).max(100000).nullable(),
  );

const candidateFieldsSchema = z.object({
  first_name: z.string().trim().min(1, "First name is required.").max(100),
  last_name: z.string().trim().min(1, "Last name is required.").max(100),
  // Email is required by the callers that can edit it (a candidate's login email isn't posted).
  email: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.email("Enter a valid email.").nullable()),
  phone: z
    .string({ error: "Phone is required." })
    .trim()
    .min(1, "Phone is required.")
    .max(40)
    .refine((v) => v.replace(/\D/g, "").length >= 10, "Enter a phone number with at least 10 digits."),
  linkedin_url: z
    .string({ error: "LinkedIn URL is required." })
    .trim()
    .min(1, "LinkedIn URL is required.")
    .regex(/linkedin\.com\/in\/[^/?#\s]+/i, "LinkedIn URL should look like https://www.linkedin.com/in/your-name"),
  location: optText,
  willing_to_relocate: z.boolean(),
  visa: z.preprocess((v) => (v ? v : null), z.enum(VISA_TYPES).nullable()),
  work_types: z.array(z.enum(EMPLOYMENT_TYPES)).min(1, "Pick at least one employment type (C2C, W2 or 1099)."),
  experience_years: optNum("Experience"),
  primary_skill: optText,
  skills: z.array(z.string()),
  expected_rate: optNum("Expected rate"),
  available_from: z.preprocess(
    (v) => (typeof v === "string" && v ? v : null),
    z.iso.date("Enter a valid date.").nullable(),
  ),
  summary: optText,
});
export type CandidateFields = z.infer<typeof candidateFieldsSchema>;

export function readCandidateForm(formData: FormData):
  | { ok: true; data: CandidateFields }
  | { ok: false; error: string } {
  const parsed = candidateFieldsSchema.safeParse({
    first_name: formData.get("first_name") ?? "",
    last_name: formData.get("last_name") ?? "",
    email: formData.get("email"),
    phone: formData.get("phone") ?? "",
    linkedin_url: formData.get("linkedin_url") ?? "",
    location: formData.get("location"),
    willing_to_relocate: formData.get("willing_to_relocate") === "on",
    visa: formData.get("visa"),
    work_types: formData.getAll("work_types"),
    experience_years: formData.get("experience_years"),
    primary_skill: formData.get("primary_skill"),
    skills: parseList(String(formData.get("skills") ?? "")).slice(0, 50),
    expected_rate: formData.get("expected_rate"),
    available_from: formData.get("available_from"),
    summary: formData.get("summary"),
  });
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: parsed.error.issues[0].message };
}

// ---------- duplicate detection ---------------------------------------------
type DupRow = { candidate_id: string | null; relation: string; owner_name: string | null; matched_on: string };

/**
 * Same email / phone / LinkedIn as an existing candidate? (hard duplicate: always blocked)
 * Runs as the signed-in staff user; the RPC reveals only the owner's name.
 */
export async function contactDuplicateMessage(c: {
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
}): Promise<string | null> {
  if (!c.email && !c.phone && !c.linkedin_url) return null;
  const supabase = await createClient();
  const { data: dup } = await supabase
    .rpc("find_candidate_duplicate", { p_email: c.email, p_phone: c.phone, p_linkedin: c.linkedin_url })
    .maybeSingle<DupRow>();
  if (!dup) return null;
  if (dup.relation === "other") return `This candidate (same ${dup.matched_on}) is owned by ${dup.owner_name ?? "another recruiter"}.`;
  if (dup.relation === "mine") return `This candidate (same ${dup.matched_on}) is already on your bench.`;
  return `This candidate (same ${dup.matched_on}) already exists and is in the unclaimed queue. Ask a bench sales manager to assign them to you.`;
}

const likeExact = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[\\%_]/g, (m) => `\\${m}`);

/**
 * Same name as an existing candidate, in either order ("Nikhil Akula" = "Akula Nikhil")?
 * A soft duplicate: names aren't unique, so the recruiter can confirm it's a different person.
 * Callers must have checked the staff role (uses the secret key; returns only name + owner).
 */
export async function nameDuplicateMessage(first: string, last: string, viewerId: string): Promise<string | null> {
  const f = likeExact(first);
  const l = likeExact(last);
  if (!f || !l) return null;
  const admin = createAdminClient();
  const cols = "first_name, last_name, owner_id, owner:profiles!candidates_owner_id_fkey(full_name)";
  const [a, b] = await Promise.all([
    admin.from("candidates").select(cols).ilike("first_name", f).ilike("last_name", l).limit(1),
    admin.from("candidates").select(cols).ilike("first_name", l).ilike("last_name", f).limit(1),
  ]);
  if (a.error || b.error) console.error("name duplicate check failed", a.error?.message ?? b.error?.message);
  type Row = { first_name: string; last_name: string; owner_id: string | null; owner: { full_name: string } | null };
  const hit = ((a.data?.[0] ?? b.data?.[0]) as Row | undefined) ?? null;
  if (!hit) return null;
  const swapped = !a.data?.[0];
  const who =
    hit.owner_id === viewerId
      ? "is already on your bench"
      : hit.owner_id
        ? `is owned by ${hit.owner?.full_name ?? "another recruiter"}`
        : "is in the unclaimed queue";
  return `A candidate named ${hit.first_name} ${hit.last_name}${swapped ? " (first and last name swapped)" : ""} ${who}. Check it isn't the same person.`;
}

/** Turn a Postgres unique-violation on the duplicate indexes into a friendly message. */
export function duplicateMessage(error: { code?: string; message?: string } | null): string | null {
  if (error?.code !== "23505") return null;
  const m = error.message ?? "";
  if (m.includes("email")) return "Another candidate already uses this email.";
  if (m.includes("phone")) return "Another candidate already uses this phone number.";
  if (m.includes("linkedin")) return "Another candidate already uses this LinkedIn profile.";
  return "This candidate already exists.";
}

// ---------- resume storage (private bucket, secret key; callers check access first) ---------
const BUCKET = "resumes";
const extFor = (mime: string) => (mime === "application/pdf" ? "pdf" : "docx");

/** Upload to a per-user pending area (before we know/confirm the candidate record). */
export async function storePendingResume(userId: string, bytes: Buffer, mimeType: string): Promise<string> {
  const path = `pending/${userId}/${randomUUID()}.${extFor(mimeType)}`;
  const { error } = await createAdminClient().storage.from(BUCKET).upload(path, bytes, { contentType: mimeType });
  if (error) throw new Error(`resume upload failed: ${error.message}`);
  return path;
}

/**
 * Move a pending upload (must belong to `userId`) onto the candidate and delete the old file.
 * Returns the new resume_path, or null if the pending path is invalid.
 */
export async function attachPendingResume(
  userId: string,
  pendingPath: string,
  candidateId: string,
  oldPath: string | null,
): Promise<string | null> {
  const prefix = `pending/${userId}/`;
  if (!pendingPath.startsWith(prefix) || pendingPath.includes("..")) return null;
  const ext = pendingPath.split(".").pop() === "pdf" ? "pdf" : "docx";
  const finalPath = `${candidateId}/${randomUUID()}.${ext}`;
  const storage = createAdminClient().storage.from(BUCKET);
  const { error } = await storage.move(pendingPath, finalPath);
  if (error) {
    console.error("resume move failed", error.message);
    return null;
  }
  if (oldPath && oldPath !== finalPath) await storage.remove([oldPath]);
  return finalPath;
}

/** Short-lived download link. Callers must have verified the viewer may see this candidate. */
export async function resumeDownloadUrl(path: string | null, downloadName?: string): Promise<string | null> {
  if (!path) return null;
  const { data } = await createAdminClient()
    .storage.from(BUCKET)
    .createSignedUrl(path, 60 * 10, downloadName ? { download: downloadName } : undefined);
  return data?.signedUrl ?? null;
}

/** Raw bytes (for attaching to emails etc.). */
export async function resumeBytes(path: string): Promise<Blob | null> {
  const { data } = await createAdminClient().storage.from(BUCKET).download(path);
  return data ?? null;
}
