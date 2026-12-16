import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { createHash } from "node:crypto";

declare module "next-auth" {
  interface Session {
    profileId?: string;
  }
}

export function googleProfileId(sub: string) {
  return createHash("sha256").update("lumina:google:" + sub).digest("hex");
}

export function isGoogleAuthConfigured(): boolean {
  const id = process.env.GOOGLE_CLIENT_ID ?? "";
  const secret = process.env.GOOGLE_CLIENT_SECRET ?? "";
  return (
    Boolean(id) &&
    Boolean(secret) &&
    !id.startsWith("your-google-client-id") &&
    !secret.startsWith("your-google-client-secret")
  );
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET,
  session: {
    strategy: "jwt",
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "unconfigured-client-id",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "unconfigured-secret",
      authorization: {
        params: {
          scope: "openid email profile",
          access_type: "online",
          prompt: "select_account",
        },
      },
    }),
  ],
  callbacks: {
    async session({ session, token }) {
      if (token.sub) session.profileId = googleProfileId(token.sub);
      return session;
    },
    // Reissue existing sessions with identity claims only, dropping legacy provider tokens.
    async jwt({ token }) {
      const { sub, name, email, picture } = token;
      return { sub, name, email, picture };
    },
  },
};
