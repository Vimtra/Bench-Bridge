export type Role = "admin" | "manager" | "recruiter" | "vendor" | "candidate";

/** Managers have every recruiter power (plus the unclaimed queue and assigning). */
export const isRecruiterLike = (role: Role) => role === "recruiter" || role === "manager";
/** Roles that may see the unclaimed queue and assign unclaimed candidates. */
export const canAssignUnclaimed = (role: Role) => role === "manager" || role === "admin";

export const ROLE_HOME: Record<Role, string> = {
  admin: "/admin",
  manager: "/recruiter",
  recruiter: "/recruiter",
  vendor: "/vendor",
  candidate: "/candidate",
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  manager: "Bench Sales Manager",
  recruiter: "Bench Sales Recruiter",
  vendor: "Vendor",
  candidate: "Candidate",
};

/**
 * What users see about THEMSELVES. Publicly (and to vendors themselves) vendors are called
 * "Recruiters"; only the internal team (recruiters, managers, admin) sees the word "Vendor".
 */
export const SELF_ROLE_LABEL: Record<Role, string> = { ...ROLE_LABEL, vendor: "Recruiter" };

export type NavItem = { href: string; label: string };

// Sections are filled in by later phases; links to unbuilt pages are kept out.
const RECRUITER_NAV: NavItem[] = [
  { href: "/recruiter", label: "Dashboard" },
  { href: "/recruiter/candidates", label: "My bench" },
  { href: "/recruiter/applications", label: "Applications" },
  { href: "/recruiter/jobs", label: "Jobs" },
  { href: "/recruiter/submissions", label: "Submissions" },
  { href: "/recruiter/hotlist", label: "Hotlist" },
  { href: "/recruiter/stats", label: "My stats" },
  { href: "/recruiter/activity", label: "My activity" },
];

export const ROLE_NAV: Record<Role, NavItem[]> = {
  admin: [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/unclaimed", label: "Unclaimed queue" },
    { href: "/admin/candidates", label: "Candidates" },
    { href: "/admin/jobs", label: "Jobs" },
    { href: "/admin/submissions", label: "Submissions" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/vendors", label: "Vendors" },
    { href: "/admin/activity", label: "Activity" },
    { href: "/admin/outbox", label: "Email outbox" },
    { href: "/admin/settings", label: "Settings" },
  ],
  recruiter: RECRUITER_NAV,
  manager: [RECRUITER_NAV[0], { href: "/recruiter/unclaimed", label: "Unclaimed queue" }, ...RECRUITER_NAV.slice(1)],
  vendor: [
    { href: "/vendor", label: "My jobs" },
    { href: "/vendor/jobs/new", label: "Post a job" },
    { href: "/vendor/company", label: "Company" },
  ],
  candidate: [
    { href: "/candidate", label: "Dashboard" },
    { href: "/candidate/profile", label: "Profile" },
    { href: "/candidate/jobs", label: "Jobs" },
    { href: "/candidate/applications", label: "My applications" },
  ],
};
