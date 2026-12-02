import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/AppShell";
import { SettingsForm } from "./SettingsForm";

export default async function AdminSettingsPage() {
  await requireRole("admin");
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsForm settings={settings} />
    </>
  );
}
