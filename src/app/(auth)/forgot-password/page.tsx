import Link from "next/link";
import { ForgotPasswordForm } from "../forms";

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight text-gray-900">Reset your password</h1>
      <p className="mb-6 text-sm text-gray-600">We&apos;ll email you a link and a code to set a new password.</p>
      <ForgotPasswordForm />
      <p className="mt-6 text-sm">
        <Link href="/login" className="font-medium text-blue-600 hover:text-blue-700">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
