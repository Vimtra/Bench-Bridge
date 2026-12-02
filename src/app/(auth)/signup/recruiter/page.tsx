import Link from "next/link";
import { VendorSignupForm } from "../../forms";

// Public name for the "vendor" role is "Recruiter" (internal staff still see "Vendor").
export default function RecruiterSignupPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-gray-900">Post requirements as a recruiter</h1>
      <p className="mt-1 mb-8 text-sm text-gray-500">Share your open roles and track how they are filled.</p>
      <VendorSignupForm />
      <p className="mt-6 text-sm text-gray-600">
        Looking for a job?{" "}
        <Link href="/signup/candidate" className="font-medium text-blue-600 hover:text-blue-700">
          Sign up as a candidate
        </Link>
      </p>
    </>
  );
}
