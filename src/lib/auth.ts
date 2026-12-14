import type { NextAuthOptions } from "next-auth";
import type { JWT } from "next-auth/jwt";
import GoogleProvider from "next-auth/providers/google";
import { PROFILE_SCOPE, YOUTUBE_READ_SCOPE } from "./google-permissions";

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

export function getAuthSecret(): string {
  return (
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "dev-only-liquid-glass-music-secret-change-in-prod"
  );
}

async function refreshGoogleAccessToken(token: JWT): Promise<JWT> {
  try {
    if (!token.refreshToken || !isGoogleAuthConfigured()) {
      return {
        ...token,
        accessToken: undefined,
        accessTokenExpires: 0,
        error: "MissingRefreshToken",
      };
    }

    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
    });

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });

    const refreshed = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
      error?: string;
    };

    if (!response.ok || !refreshed.access_token) {
      throw new Error(refreshed.error || "Failed to refresh Google token");
    }

    return {
      ...token,
      accessToken: refreshed.access_token,
      accessTokenExpires:
        Date.now() + (refreshed.expires_in ?? 3600) * 1000,
      refreshToken: refreshed.refresh_token ?? token.refreshToken,
      error: undefined,
    };
  } catch (err) {
    console.error("[auth] Error refreshing Google access token:", err);
    return {
      ...token,
      accessToken: undefined,
      accessTokenExpires: 0,
      error: "RefreshAccessTokenError",
    };
  }
}

export const authOptions: NextAuthOptions = {
  secret: getAuthSecret(),
  session: {
    strategy: "jwt",
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "unconfigured-client-id",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "unconfigured-secret",
      authorization: {
        params: {
          scope: PROFILE_SCOPE,
          access_type: "online",
          prompt: "select_account",
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      // The identity session works without storing Google API credentials.
      if (account) {
        const youtubeGranted = account.scope?.split(/\s+/).includes(YOUTUBE_READ_SCOPE);
        return {
          ...token,
          accessToken: youtubeGranted ? account.access_token : undefined,
          refreshToken: youtubeGranted ? account.refresh_token : undefined,
          accessTokenExpires: youtubeGranted
            ? (account.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000
            : undefined,
          error: undefined,
        };
      }

      // Token still valid (with 60s refresh cushion)
      if (
        token.accessToken &&
        token.accessTokenExpires &&
        Date.now() < token.accessTokenExpires - 60_000
      ) {
        return token;
      }

      // Access token expired — automatically refresh via Google OAuth
      if (token.refreshToken) {
        return refreshGoogleAccessToken(token);
      }

      if (token.accessToken) {
        return { ...token, accessToken: undefined, error: "MissingRefreshToken" };
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub;
      }
      session.hasAccessToken = Boolean(token.accessToken);
      session.error = token.error;
      return session;
    },
  },
};
