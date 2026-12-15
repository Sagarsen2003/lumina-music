import type { NextRequest } from "next/server";
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);

type Context = { params: Promise<{ nextauth: string[] }> };

async function identityAuth(request: NextRequest, context: Context) {
  const { nextauth } = await context.params;
  // Older clients can append OAuth overrides. Only use the configured profile scopes.
  if (nextauth[0] === "signin" && nextauth[1] === "google") {
    request.nextUrl.search = "";
  }
  return handler(request, context);
}

export { identityAuth as GET, identityAuth as POST };
