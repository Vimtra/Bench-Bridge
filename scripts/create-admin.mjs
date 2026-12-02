// Creates (or promotes) the BenchBridge admin account.
// Usage:  npm run create-admin -- admin@yourcompany.com "Admin Name"
// You'll be asked for the password in the terminal.

import { createInterface } from "node:readline/promises";
import { stdin, stdout, argv, exit, env } from "node:process";
import { createClient } from "@supabase/supabase-js";

const [email, fullName = "Admin"] = argv.slice(2);
if (!email) {
  console.error('Usage: npm run create-admin -- admin@yourcompany.com "Admin Name"');
  exit(1);
}

const secret = env.SUPABASE_SECRET_KEY;
if (!env.NEXT_PUBLIC_SUPABASE_URL || !secret) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local");
  exit(1);
}
const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin; // drop any pasted path like /rest/v1/

const supabase = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Look for an existing user with this email.
async function findUser(target) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === target.toLowerCase());
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

const existing = await findUser(email);

if (existing) {
  await supabase.auth.admin.updateUserById(existing.id, {
    app_metadata: { ...existing.app_metadata, role: "admin" },
  });
  const { error } = await supabase
    .from("profiles")
    .update({ role: "admin", vendor_company_id: null, status: "active" })
    .eq("id", existing.id);
  if (error) throw error;
  console.log(`Existing user ${email} is now an admin.`);
  exit(0);
}

const rl = createInterface({ input: stdin, output: stdout });
const password = await rl.question("Choose a password for the admin (min 8 chars): ");
rl.close();
if (password.length < 8) {
  console.error("Password must be at least 8 characters.");
  exit(1);
}

const { error } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  app_metadata: { role: "admin" },
  user_metadata: { full_name: fullName },
});
if (error) {
  console.error("Failed to create admin:", error.message);
  exit(1);
}
console.log(`Admin ${email} created. Sign in at /login.`);
