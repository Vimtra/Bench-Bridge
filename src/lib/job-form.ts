import { z } from "zod";
import { EMPLOYMENT_TYPES, VISA_TYPES, WORK_MODES } from "@/lib/constants";

// Shared validation for the job form (vendor posting/editing and admin editing).
const optionalNumber = (label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number({ error: `${label} must be a number.` }).min(0, `${label} can't be negative.`).optional(),
  );

const optionalText = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
  z.string().optional(),
);

const jobSchema = z.object({
  title: z.string().trim().min(1, "Job title is required.").max(200),
  description: z.string().trim().max(20000).default(""),
  end_client: optionalText,
  skills: z.string().default(""),
  experience_min: optionalNumber("Minimum experience"),
  location: optionalText,
  work_mode: z.enum(WORK_MODES.map((m) => m.value) as [string, ...string[]], {
    error: "Choose a work mode.",
  }),
  employment_types: z.array(z.enum(EMPLOYMENT_TYPES)).min(1, "Choose at least one employment type."),
  visa_allowed: z.array(z.enum(VISA_TYPES)).default([]),
  duration: optionalText,
  positions: z.preprocess(
    (v) => (v === "" || v == null ? 1 : Number(v)),
    z.number().int("Positions must be a whole number.").min(1, "Positions must be at least 1.").max(500),
  ),
  max_bill_rate: optionalNumber("Max bill rate"),
  contact_email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.email("Enter a valid contact email.").optional(),
  ),
});

export function readJobForm(formData: FormData) {
  return jobSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    end_client: formData.get("end_client"),
    skills: formData.get("skills") ?? "",
    experience_min: formData.get("experience_min"),
    location: formData.get("location"),
    work_mode: formData.get("work_mode"),
    employment_types: formData.getAll("employment_types"),
    visa_allowed: formData.getAll("visa_allowed"),
    duration: formData.get("duration"),
    positions: formData.get("positions"),
    max_bill_rate: formData.get("max_bill_rate"),
    contact_email: formData.get("contact_email"),
  });
}

