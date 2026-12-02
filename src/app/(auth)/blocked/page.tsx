import { logout } from "@/app/auth/actions";
import { SubmitButton } from "@/components/ui";

export default function BlockedPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight text-gray-900">Account disabled</h1>
      <p className="mb-6 text-sm text-gray-600">
        Your account has been disabled by an administrator. Contact the BenchBridge team if you think
        this is a mistake.
      </p>
      <form action={logout}>
        <SubmitButton variant="secondary">Sign out</SubmitButton>
      </form>
    </>
  );
}
