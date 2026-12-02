import Link from "next/link";
import { CandidateSignupForm } from "../../forms";
import { ApplyContext } from "../../ApplyContext";
import { ApplySteps } from "@/components/ApplySteps";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CandidateSignupPage({ searchParams }: Props) {
  const params = await searchParams;
  const raw = typeof params.next === "string" ? params.next : "";
  // Only carry a shared-job apply link through sign-up.
  const next = /^\/jobs\/[0-9a-f-]{36}\/apply(\?ref=[0-9a-f-]{36})?$/i.test(raw) ? raw : undefined;

  return (
    <>
      {next && <ApplySteps current={1} />}
      {next && <ApplyContext next={next} />}
      <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
        {next ? "Step 1: create your account" : "Create your candidate profile"}
      </h1>
      <p className="mt-1 mb-8 text-sm text-gray-500">
        {next
          ? "Next you'll complete your profile (upload your resume to fill it in), and we'll send your application automatically."
          : "Free. Our bench sales team markets you to hiring recruiters. Your contact details stay private."}
      </p>
      <CandidateSignupForm next={next} />
      {next ? (
        <p className="mt-6 text-sm text-gray-600">
          Already have an account?{" "}
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-blue-600 hover:text-blue-700">
            Sign in to apply
          </Link>
        </p>
      ) : (
        <p className="mt-6 text-sm text-gray-600">
          Are you a recruiter with open roles?{" "}
          <Link href="/signup/recruiter" className="font-medium text-blue-600 hover:text-blue-700">
            Post requirements
          </Link>
        </p>
      )}
    </>
  );
}
