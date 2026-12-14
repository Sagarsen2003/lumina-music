import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import "./player.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Lumina Music",
  description: "Discover music, listen to Lumina Originals and bring your own tracks for offline playback with a 10-band equalizer.",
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
