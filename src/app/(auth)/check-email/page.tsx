import Link from "next/link";
import { ApplySteps } from "@/components/ApplySteps";
import { SignupCodeForm } from "../forms";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CheckEmailPage({ searchParams }: Props) {
  const { email, apply } = await searchParams;
  const applying = apply === "1"; // signed up from a shared job link
  return (
    <>
      {applying && <ApplySteps current={1} />}
      <h1 className="mb-2 text-2xl font-semibold tracking-tight text-gray-900">Check your email</h1>
      <p className="text-sm text-gray-600">
        We sent a verification link{typeof email === "string" ? <> to <strong>{email}</strong></> : null}.
        Click it, or enter the code from that email below.
      </p>
      {typeof email === "string" && /^[^\s@]+@[^\s@]+$/.test(email) && (
        <div className="mt-5">
          <SignupCodeForm email={email} />
        </div>
      )}
      {applying && (
        <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-950">
          Your application is saved. After you verify, we&apos;ll take you straight to step 2 (complete
          your profile) and send the application when you save. This works even if you open the link on another device.
        </p>
      )}
      <p className="mt-6 text-sm">
        <Link href="/login" className="font-medium text-blue-600 hover:text-blue-700">
          Go to sign in
        </Link>
      </p>
    </>
  );
}
