import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    user: session?.user || null,
    displayName: session?.displayName || null,
    role: session?.role || null,
    sessionId: session?.sessionId || null,
  });
}
