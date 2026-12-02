import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Settings = {
  company_name: string;
  duplicate_client_window_days: number;
  rtr_email_template: string;
  vendor_email_template: string;
};

export const DEFAULT_SETTINGS: Settings = {
  company_name: "BenchBridge",
  duplicate_client_window_days: 90,
  rtr_email_template:
    "Hi {{candidate_name}},\n\nPlease authorize {{company}} to represent you for {{job_title}} at {{pay_rate}}/hr.\nAccept or decline here: {{link}}\n\nThanks,\n{{recruiter_name}}",
  vendor_email_template:
    "Hi,\n\nPlease find attached the resume of {{candidate_name}} for {{job_title}}.\n\nSummary: {{summary}}\nSkills: {{skills}}\nExperience: {{experience}} years\nVisa: {{visa}}\nLocation: {{location}}\nAvailability: {{availability}}\nRate: {{bill_rate}}/hr\n\nRegards,\n{{recruiter_name}}\n{{company}}",
};

/** All settings (any signed-in user may read them), with defaults for missing rows. */
export async function getSettings(): Promise<Settings> {
  const supabase = await createClient();
  const { data } = await supabase.from("settings").select("key, value");
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const row of data ?? []) {
    const k = row.key as keyof Settings;
    if (!(k in out)) continue;
    if (k === "duplicate_client_window_days") {
      const n = Number(row.value);
      if (Number.isFinite(n) && n >= 0) out[k] = n;
    } else if (typeof row.value === "string") {
      out[k] = row.value;
    }
  }
  return out;
}

/** "Hi {{candidate_name}}" + {candidate_name: "Ann"} → "Hi Ann". Unknown placeholders become "". */
export function renderTemplate(tpl: string, vars: Record<string, string | number | null | undefined>): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v === null || v === undefined || v === "" ? "—" : String(v);
  });
}
