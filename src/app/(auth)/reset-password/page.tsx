import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { ResetPasswordForm } from "../forms";

export default async function ResetPasswordPage() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <>
        <h1 className="mb-2 text-2xl font-semibold tracking-tight text-gray-900">Link expired</h1>
        <p className="text-sm text-gray-600">
          This reset link is invalid or has expired.{" "}
          <Link href="/forgot-password" className="font-medium text-blue-600 hover:text-blue-700">
            Request a new one
          </Link>
          .
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight text-gray-900">Set a new password</h1>
      <ResetPasswordForm />
    </>
  );
}
