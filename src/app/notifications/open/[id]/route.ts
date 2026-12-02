import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safePath } from "@/lib/safe-path";

// Marks a notification read, then follows its link. RLS: own notifications only.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .select("link")
    .maybeSingle();
  const link = safePath(data?.link, "/notifications");
  // Relative Location: request.nextUrl.origin is "0.0.0.0" when the server listens on all interfaces.
  return new NextResponse(null, { status: 303, headers: { Location: link } });
}
