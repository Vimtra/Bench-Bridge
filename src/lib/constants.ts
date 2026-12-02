export const VISA_TYPES = [
  "USC",
  "GC",
  "GC-EAD",
  "H1B",
  "H4-EAD",
  "L2-EAD",
  "OPT",
  "STEM-OPT",
  "CPT",
  "TN",
  "Other",
] as const;

export const EMPLOYMENT_TYPES = ["C2C", "W2", "1099"] as const;

export const WORK_MODES = [
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "Onsite" },
] as const;
export type WorkMode = (typeof WORK_MODES)[number]["value"];

export const JOB_STATUSES = [
  { value: "open", label: "Open" },
  { value: "on_hold", label: "On Hold" },
  { value: "filled", label: "Filled" },
  { value: "closed", label: "Closed" },
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number]["value"];

export const JOB_STATUS_LABEL: Record<JobStatus, string> = Object.fromEntries(
  JOB_STATUSES.map((s) => [s.value, s.label]),
) as Record<JobStatus, string>;

export const WORK_MODE_LABEL: Record<WorkMode, string> = Object.fromEntries(
  WORK_MODES.map((m) => [m.value, m.label]),
) as Record<WorkMode, string>;

/** "java, Spring Boot ,, AWS" → ["java", "Spring Boot", "AWS"] (deduped, case-insensitive) */
export function parseList(input: string | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of (input ?? "").split(/[,\n]/)) {
    const v = raw.trim();
    if (v && !seen.has(v.toLowerCase())) {
      seen.add(v.toLowerCase());
      out.push(v);
    }
  }
  return out;
}

export function formatRate(rate: number | string | null | undefined): string {
  if (rate === null || rate === undefined || rate === "") return "—";
  return `$${Number(rate).toFixed(2).replace(/\.00$/, "")}/hr`;
}
