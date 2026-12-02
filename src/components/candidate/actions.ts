"use server";

import { requireRole } from "@/lib/auth";
import { parseResume, readResumeUpload } from "@/lib/ai/parse-resume";
import type { ParsedResume } from "@/lib/ai/resume-schema";
import { contactDuplicateMessage, nameDuplicateMessage, storePendingResume } from "@/lib/candidates";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";

/**
 * Daily caps per person (rolling 24 h), so one account can't fill storage or use up the
 * AI quota (the Gemini free tier is a small, project-wide daily allowance) for everyone.
 */
const DAILY_LIMITS = {
  candidate: { uploads: 10, parses: 5 },
  staff: { uploads: 150, parses: 100 },
};

async function usageToday(userId: string): Promise<{ uploads: number; parses: number }> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  // Secret key: counting only, after the role check in uploadResume.
  const base = () =>
    createAdminClient()
      .from("activity_log")
      .select("id", { count: "exact", head: true })
      .eq("actor_id", userId)
      .eq("action", "resume.uploaded")
      .gte("created_at", since);
  const [uploads, parses] = await Promise.all([base(), base().eq("details->>ai", "true")]);
  return { uploads: uploads.count ?? 0, parses: parses.count ?? 0 };
}

export type ResumeUploadResult =
  | { error: string; pendingPath?: undefined; parsed?: undefined; parseError?: undefined; duplicateWarning?: undefined }
  | {
      error?: undefined;
      pendingPath: string;
      filename: string;
      parsed: ParsedResume | null;
      parseError: string | null;
      /** staff "Add candidate" only: this resume looks like someone already in the system */
      duplicateWarning: string | null;
    };

/**
 * Store an uploaded resume in the uploader's pending area and (optionally) AI-parse it.
 * The form later attaches the pending file to a candidate on save.
 */
export async function uploadResume(formData: FormData): Promise<ResumeUploadResult> {
  const user = await requireRole("candidate", "recruiter", "admin");
  const file = await readResumeUpload(formData.get("resume"));
  if (!file) return { error: "Choose a PDF or DOCX file." };
  if ("error" in file) return { error: file.error };

  const limits = user.role === "candidate" ? DAILY_LIMITS.candidate : DAILY_LIMITS.staff;
  const used = await usageToday(user.id);
  if (used.uploads >= limits.uploads)
    return { error: "You've uploaded too many resumes in the last 24 hours. Please try again tomorrow." };
  // Over the AI cap: still store the file, just skip auto-fill.
  const wantsAi = formData.get("autofill") === "1";
  const aiAllowed = wantsAi && used.parses < limits.parses;

  let pendingPath: string;
  try {
    pendingPath = await storePendingResume(user.id, file.bytes, file.mimeType);
  } catch (e) {
    console.error(e);
    return { error: "Upload failed. Please try again." };
  }

  await logActivity(user.id, "resume.uploaded", "user", user.id, { ai: aiAllowed });
  if (!aiAllowed) {
    const parseError = wantsAi ? "Auto-fill limit reached for today, so please fill in the fields yourself." : null;
    return { pendingPath, filename: file.filename, parsed: null, parseError, duplicateWarning: null };
  }
  const result = await parseResume(file);
  const parsed = result.ok ? result.data : null;

  // Warn right away (before the recruiter fills in the rest) if this person already exists.
  let duplicateWarning: string | null = null;
  if (parsed && formData.get("check_duplicates") === "1" && user.role !== "candidate") {
    duplicateWarning =
      (await contactDuplicateMessage({ email: parsed.email, phone: parsed.phone, linkedin_url: parsed.linkedin_url })) ??
      (parsed.first_name && parsed.last_name
        ? await nameDuplicateMessage(parsed.first_name, parsed.last_name, user.id)
        : null);
  }

  return {
    pendingPath,
    filename: file.filename,
    parsed,
    parseError: result.ok ? null : result.error,
    duplicateWarning,
  };
}
