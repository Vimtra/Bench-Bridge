// Rule-based candidate ↔ job match score (0–100). Pure function: safe on server or client.
// Weights (SPEC §5): skills 60, visa 15, employment type 10, location/mode 10, experience 5.

export type MatchCandidate = {
  skills: string[];
  primary_skill?: string | null;
  visa?: string | null;
  work_types?: string[] | null;
  location?: string | null;
  willing_to_relocate?: boolean | null;
  experience_years?: number | string | null;
};

export type MatchJob = {
  skills: string[];
  visa_allowed?: string[] | null;
  employment_types?: string[] | null;
  location?: string | null;
  work_mode?: string | null; // remote | hybrid | onsite
  experience_min?: number | string | null;
};

export type MatchBreakdown = {
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\.js\b/g, "js")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();

function skillMatches(jobSkill: string, candidateSkills: string[]): boolean {
  const j = norm(jobSkill);
  if (!j) return false;
  return candidateSkills.some((c) => {
    const n = norm(c);
    return n === j || (j.length >= 3 && n.includes(j)) || (n.length >= 3 && j.includes(n));
  });
}

/** City/state comparison: "Dallas, TX" vs "Irving, TX" → same state counts as partial. */
function locationScore(cand: MatchCandidate, job: MatchJob): number {
  if (job.work_mode === "remote") return 1;
  const jl = (job.location ?? "").toLowerCase();
  const cl = (cand.location ?? "").toLowerCase();
  if (!jl) return 1;
  if (cand.willing_to_relocate) return 0.9;
  if (!cl) return 0.5;
  const city = (s: string) => s.split(",")[0].trim();
  const state = (s: string) => (s.split(",")[1] ?? "").trim();
  if (city(jl) && city(jl) === city(cl)) return 1;
  if (state(jl) && state(jl) === state(cl)) return 0.6;
  return job.work_mode === "hybrid" ? 0.2 : 0;
}

export function matchBreakdown(cand: MatchCandidate, job: MatchJob): MatchBreakdown {
  const candSkills = [...(cand.skills ?? []), ...(cand.primary_skill ? [cand.primary_skill] : [])];
  const jobSkills = job.skills ?? [];

  const matchedSkills = jobSkills.filter((s) => skillMatches(s, candSkills));
  const missingSkills = jobSkills.filter((s) => !matchedSkills.includes(s));
  const skillPart = jobSkills.length ? matchedSkills.length / jobSkills.length : 0.5;

  const visaAllowed = job.visa_allowed ?? [];
  const visaPart = !visaAllowed.length ? 1 : cand.visa ? (visaAllowed.includes(cand.visa) ? 1 : 0) : 0.5;

  const empTypes = job.employment_types ?? [];
  const candTypes = cand.work_types ?? [];
  const empPart = !empTypes.length ? 1 : !candTypes.length ? 0.5 : empTypes.some((t) => candTypes.includes(t)) ? 1 : 0;

  const minExp = job.experience_min == null || job.experience_min === "" ? null : Number(job.experience_min);
  const exp = cand.experience_years == null || cand.experience_years === "" ? null : Number(cand.experience_years);
  const expPart = minExp == null ? 1 : exp == null ? 0.5 : exp >= minExp ? 1 : Math.max(0, exp / minExp);

  const score = Math.round(
    skillPart * 60 + visaPart * 15 + empPart * 10 + locationScore(cand, job) * 10 + expPart * 5,
  );
  return { score: Math.max(0, Math.min(100, score)), matchedSkills, missingSkills };
}

export function matchScore(cand: MatchCandidate, job: MatchJob): number {
  return matchBreakdown(cand, job).score;
}
