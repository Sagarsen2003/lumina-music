import { MusicApp } from "@/components/MusicApp";

export default function HomePage() {
  return (
    <>
      <link rel="preconnect" href="https://creatornode.audius.co" />
      <link rel="preconnect" href="https://api.audius.co" crossOrigin="anonymous" />
      <MusicApp />
    </>
  );
}
