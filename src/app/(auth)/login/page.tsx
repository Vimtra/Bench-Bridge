import Link from "next/link";
import { LoginForm } from "../forms";
import { ApplyContext } from "../ApplyContext";
import { ApplySteps } from "@/components/ApplySteps";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LoginPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const initialError =
    params.error === "link_expired"
      ? "That link is invalid or has expired. Please try again."
      : params.error === "link_signin"
        ? "Your email is confirmed. Please sign in to continue."
        : undefined;
  const applying = Boolean(next?.match(/^\/jobs\/[0-9a-f-]{36}\/apply(\?ref=[0-9a-f-]{36})?$/i));

  return (
    <>
      {applying && <ApplySteps current={1} signIn />}
      {applying && <ApplyContext next={next!} />}
      <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{applying ? "Sign in to apply" : "Welcome back"}</h1>
      <p className="mt-1 mb-8 text-sm text-gray-500">
        {applying ? "Sign in with your candidate account." : "Sign in to your BenchBridge account."}
      </p>
      <LoginForm next={next} initialError={initialError} />
      <p className="mt-6 text-sm text-gray-600">
        New here?{" "}
        <Link
          href={applying ? `/signup/candidate?next=${encodeURIComponent(next!)}` : "/signup"}
          className="font-medium text-blue-600 hover:text-blue-700"
        >
          {applying ? "Create a free candidate account" : "Create an account"}
        </Link>
      </p>
    </>
  );
}
