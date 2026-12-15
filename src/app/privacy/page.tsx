import type { Metadata } from "next";
import { LegalPageShell, type LegalSection } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Privacy Policy — Lumina Music",
  description:
    "How Lumina Music handles Google OAuth authentication, YouTube readonly library sync, and browser-local storage.",
};

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "1. Overview",
    paragraphs: [
      "Lumina Music is a web music player application available at https://lumina-music-seven.vercel.app. You can browse featured sections, explore charts, search, and listen without signing in, or optionally connect a Google Account to sync your personal YouTube Music library.",
    ],
  },
  {
    heading: "2. Google Account Data We Access",
    paragraphs: [
      "Google sign-in requests openid, email and profile to identify your account and display your name, email and profile picture.",
      "Only if you choose YouTube sync during or after sign-in do we request https://www.googleapis.com/auth/youtube.readonly to read playlists, liked music and subscriptions. You can use Lumina without granting this access.",
    ],
  },
  {
    heading: "3. How Data Is Stored",
    paragraphs: [
      "Authentication tokens are stored inside an encrypted HttpOnly session cookie managed by NextAuth so your browser stays signed in across requests. Lumina Music does not store your Google OAuth library data in an external database or sell user data to third parties.",
      "Listening history and playlists are stored in your browser under your current account or guest profile. Settings, downloaded Lumina tracks and imported audio are shared across profiles in this browser. Imported audio files stay on the device.",
      "Optional desktop companion sync opens YouTube Music Home and History in background tabs after you pair your Lumina account. It reads song titles, artists and public video IDs on those pages. It keeps a random pairing ID and a hash of the YouTube profile image path to detect profile changes. It does not request passwords or cookies.",
      "Lumina caches up to 36 recent songs and 16 Quick picks per account in this browser. Artwork, playback and recommendations may use the track IDs and metadata. Disconnect the companion in your account menu to remove its saved tracks and pairing. Signing out hides the tracks but preserves pairing for your next sign-in.",
      "If you import Google Takeout history, Lumina reads the file in this browser and keeps up to 36 recent entries. The original file is never uploaded. Track names, artist names and IDs may be used to load artwork, request recommendations and play music.",
      "The browser caches a public copy of the Downloads page for offline access. Remove individual files in Downloads or clear site data to remove all saved files and settings.",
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
      subtitle="Clear summary of how Lumina Music handles optional Google Sign-In, YouTube read-only sync, and browser-local storage."
      lastUpdated="December 15, 2026"
      sections={PRIVACY_SECTIONS}
    />
  );
}
