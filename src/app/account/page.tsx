import { requireUser } from "@/lib/auth";
import { AppShell, PageHeader } from "@/components/AppShell";
import { SELF_ROLE_LABEL } from "@/lib/roles";
import { PasswordForm, ProfileForm } from "./AccountForms";

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <PageHeader title="Account" description={`${user.email} · ${SELF_ROLE_LABEL[user.role]}`} />
      <div className="grid gap-6 md:grid-cols-2">
        <ProfileForm fullName={user.fullName} phone={user.phone} />
        <PasswordForm />
      </div>
    </AppShell>
  );
}
