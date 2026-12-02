import { redirect } from "next/navigation";

// Old link: the public sign-up page is now /signup/recruiter.
export default function VendorSignupRedirect() {
  redirect("/signup/recruiter");
}
