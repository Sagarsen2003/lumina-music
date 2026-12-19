import { MusicApp } from "@/components/MusicApp";

export default function HomePage() {
  return (
    <>
      <link rel="preconnect" href="https://yt3.googleusercontent.com" />
      <link rel="preconnect" href="https://lh3.googleusercontent.com" />
      {process.env.VERCEL && !process.env.STREAM_BACKEND_URL && (
        <link rel="preconnect" href="https://www.youtube.com" />
      )}
      <MusicApp />
    </>
  );
}
