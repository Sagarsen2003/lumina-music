import type { Metadata } from "next";
import { LegalPageShell, type LegalSection } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Privacy Policy — Lumina Music",
  description:
    "How Lumina Music handles Google sign-in, public music playback and storage in your browser.",
};

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "1. Overview",
    paragraphs: [
      "You can browse, search and listen as a guest. Signing in with Google selects a separate local library in this browser.",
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
      "Listening history and playlists are stored in your browser under your current account or guest profile. Settings, downloaded Lumina tracks and imported audio are shared across profiles in this browser. Imported audio files stay on the device.",
      "Catalog searches, artwork, lyrics, recommendations and embedded playback involve third-party services. These requests may include search terms, song titles, artist names and track IDs.",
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
      subtitle="How Google sign-in, music playback and storage in this browser work."
      lastUpdated="December 15, 2026"
      sections={PRIVACY_SECTIONS}
    />
  );
}
