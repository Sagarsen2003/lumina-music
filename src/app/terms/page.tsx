import type { Metadata } from "next";
import { LegalPageShell, type LegalSection } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Terms of Service — Lumina Music",
  description:
    "Terms of Service for using the Lumina Music web player and optional Google sign-in.",
};

const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "1. Acceptance of Terms",
    paragraphs: [
      "By accessing or using Lumina Music (https://lumina-music-seven.vercel.app), you agree to use the application only for lawful, personal, and non-commercial listening purposes.",
    ],
  },
  {
    heading: "2. Google Account & YouTube Integration",
    paragraphs: [
      "Google sign-in is optional. Signed-in profiles sync their Lumina library and preferences through Supabase. Guest libraries stay in the current browser.",
      "You remain responsible for complying with Google's and YouTube's Terms of Service when accessing content through your account.",
    ],
  },
  {
    heading: "3. Third-Party Media & Availability",
    paragraphs: [
      "You can save Lumina Originals for offline playback and import audio you have the right to use. Other music, metadata, artwork and lyrics come from third-party services. Availability and playback depend on third-party upstream services and network conditions.",
    ],
  },
  {
    heading: "4. Disclaimer",
    paragraphs: [
      "Lumina Music is provided on an 'as is' and 'as available' basis without warranties of any kind. The developer is not liable for interruptions, third-party API limits, or loss of stored library data.",
    ],
  },
  {
    heading: "5. Contact",
    paragraphs: [
      "Questions about these terms can be sent to sajalkumarsengupta86@gmail.com.",
    ],
  },
];

export default function TermsOfServicePage() {
  return (
    <LegalPageShell
      activePage="terms"
      title="Terms of Service"
      subtitle="Guidelines and conditions for using Lumina Music and optional Google sign-in."
      lastUpdated="December 16, 2026"
      sections={TERMS_SECTIONS}
    />
  );
}
