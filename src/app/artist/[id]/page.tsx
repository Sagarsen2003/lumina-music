import { notFound } from "next/navigation";
import { MusicApp } from "@/components/MusicApp";

export default async function ArtistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^UC[\w-]{22}$/.test(id)) notFound();
  return <MusicApp initialArtistId={id} />;
}
