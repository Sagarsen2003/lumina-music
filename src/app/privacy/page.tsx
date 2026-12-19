import type { Metadata } from "next";
import { LegalPageShell, type LegalSection } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Privacy Policy — Lumina Music",
  description:
    "How Lumina Music handles Google sign-in, public music playback and library sync.",
};

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "1. Overview",
    paragraphs: [
      "The audio-only catalog uses Audius. Lumina sends music searches to Audius, and your browser requests artwork and streams from its network. The separate YouTube option uses the YouTube player.",
      "You can browse, search and listen as a guest. Signing in with Google connects your personal Lumina library across devices. Guest listening stays in this browser.",
    ],
  },
  {
    heading: "2. Google Account Data We Access",
    paragraphs: [
      "Google sign-in requests openid, email and profile to identify your account and display your name, email and profile picture.",
      "Lumina does not request permission to read or change your YouTube account.",
    ],
  },
  {
    heading: "3. How Data Is Stored",
    paragraphs: [
      "NextAuth uses an encrypted, HTTP-only session cookie to keep you signed in. Lumina does not retain Google access or refresh tokens in your session.",
      "When you sign in, Lumina syncs your playlists, liked songs, recent listening history, theme, transparency and audio preferences through Supabase in Mumbai, India. This includes existing library items saved under the same signed-in profile in this browser. Lumina uses a hashed Google account identifier to find your library.",
      "This browser keeps a copy for offline changes. Signing out leaves browser data in place. On shared computers, clear site data after signing out. Downloads and imported files are shared across profiles in the same browser. Audio files and entries for imported tracks stay on the device.",
      "Catalog searches, artwork, lyrics, recommendations and embedded playback involve third-party services. These requests may include search terms, song titles, artist names and track IDs.",
      "The browser caches a public copy of the Downloads page for offline access. Remove individual files in Downloads or clear site data to remove local copies. Clearing browser data does not delete your synced library.",
    ],
  },
  {
    heading: "4. Google API Services User Data Policy",
    paragraphs: [
      "Lumina Music's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
      "We do not share, transfer, or sell Google user data to advertising networks, data brokers, or unrelated third parties.",
    ],
  },
  {
    heading: "5. Revoking Access & Data Deletion",
    paragraphs: [
      "You can sign out inside the Lumina Music account menu at any time, which clears your active session cookie.",
      "Remove likes and playlists in Library, or use Clear history to remove recent plays. Wait for the synced status before signing out. For full deletion of your cloud record, contact the developer below.",
      "You may also revoke Lumina Music's access permanently at any time from your Google Account Security permissions page at https://myaccount.google.com/permissions, and clear localStorage/IndexedDB in your browser settings to erase locally cached playback history.",
    ],
  },
  {
    heading: "6. Contact",
    paragraphs: [
      "If you have questions or privacy requests regarding Lumina Music, contact the developer at sajalkumarsengupta86@gmail.com.",
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      activePage="privacy"
      title="Privacy Policy"
      subtitle="How Google sign-in, music playback and library sync work."
      lastUpdated="December 16, 2026"
      sections={PRIVACY_SECTIONS}
    />
  );
}
