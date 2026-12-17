import { NextResponse, type NextRequest } from "next/server";
import { isCrossSiteMutation } from "@/lib/security/origin";

export function proxy(request: NextRequest) {
  if (isCrossSiteMutation(request)) {
    return NextResponse.json(
      { error: "Cross-Site-Anfrage abgelehnt." },
      { status: 403 },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
