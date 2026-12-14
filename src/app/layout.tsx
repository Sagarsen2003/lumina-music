import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Lumina Music — Spatial YouTube Music Player",
  description:
    "Lumina Music: Apple Liquid Glass 27 spatial music experience with ad-free audio streaming, Google YouTube Music sync, dynamic artwork refraction, and time-synced lyrics.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,

};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            if (localStorage.getItem('lumina:theme') === 'dark') {
              document.documentElement.dataset.theme = 'dark';
            }
          } catch {}
        ` }} />
      </head>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
