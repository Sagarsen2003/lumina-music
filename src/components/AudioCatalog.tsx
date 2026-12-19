"use client";

import { useEffect, useState } from "react";
import { Disc3, Headphones, Play, Radio, Video } from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { audioGenres, featuredAlbums, type AudioResults } from "@/lib/audius";
import { collection, isNativeTrack } from "@/lib/collection";
import type { AlbumSummary, NavTab, Track } from "@/types/music";
import { ArtworkImage } from "./ui/LiquidGlass";
import { VirtualizedTrackList } from "./VirtualizedTrackList";

export function CatalogSwitch({youtube, select}: {youtube: boolean; select: (value: boolean) => void}) {
  return (
    <div className="source-picker" role="group" aria-label="Music source">
      <button aria-pressed={!youtube} onClick={() => select(false)}><Headphones size={15} /> Audio only</button>
      <button aria-pressed={youtube} onClick={() => select(true)}><Video size={16} /> YouTube</button>
    </div>
  );
}

const headings = {home: "Home", search: "Search", new: "Explore", radio: "Radio"};
const cache = new Map<string, {data: AudioResults; expires: number}>();

export function AudioCatalog({tab, query, openAlbum, switcher, genre, onGenre}: {
  tab: Exclude<NavTab, "library">;
  query: string;
  openAlbum: (album: AlbumSummary) => void;
  switcher: React.ReactNode;
  genre: string;
  onGenre: (value: string) => void;
}) {
  const { playQueue, playRadio } = useAudio();
  const { recentlyPlayed } = useLibrary();
  const search = tab === "search" ? query.trim() : "";
  const hasGenres = tab === "new" || tab === "radio";
  const filter = hasGenres ? genre : "All";
  const url = "/api/audio?" + new URLSearchParams({q: search, genre: filter});
  const [result, setResult] = useState<{url: string; data: AudioResults | null}>();
  const [showAll, setShowAll] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      const hit = cache.get(url);
      if (hit && hit.expires > Date.now()) {
        setResult({url, data: hit.data});
        return;
      }
      try {
        const res = await fetch(url, {signal: abort.signal});
        if (!res.ok) throw new Error("Catalog unavailable");
        const data: AudioResults = await res.json();
        if (abort.signal.aborted) return;
        if (cache.size >= 25) cache.delete(cache.keys().next().value!);
        cache.set(url, {data, expires: Date.now() + 120000});
        setResult({url, data});
      } catch {
        if (!abort.signal.aborted) setResult({url, data: null});
      }
    }, search ? 400 : 0);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [url, attempt, search]);

  const data = result?.url === url ? result.data : undefined;
  const albums = data?.albums ?? (!search && filter === "All" ? featuredAlbums : []);
  const songs = data?.tracks ?? [];
  const recent = recentlyPlayed.filter(t => isNativeTrack(t.videoId)).slice(0, 6);
  const originals = collection.filter(track =>
    (track.artist + " Originals " + track.title).toLowerCase().includes(search.toLowerCase()));
  const station = tab === "radio";
  const playStation = () => {
    const list = [...songs];
    for (let i = list.length - 1; i > 0; i--) {
      const next = Math.floor(Math.random() * (i + 1));
      [list[i], list[next]] = [list[next], list[i]];
    }
    if (list.length) playRadio(list[0], list.slice(1));
  };
  const shelf = (title: string, tracks: Track[]) => (
    <section className="audio-shelf">
      <h2>{title}</h2>
      <div className="audio-covers no-scrollbar">
        {tracks.map((track, i) => (
          <button key={track.videoId} onClick={() => playQueue(tracks, i)} aria-label={"Play " + track.title}>
            <ArtworkImage src={track.thumbnail} alt="" className="w-full aspect-square" />
            <strong>{track.title}</strong><span>{track.artist}</span>
          </button>
        ))}
      </div>
    </section>
  );
  return (
    <div className="audio-catalog">
      <div className="music-intro flex items-center justify-between flex-wrap gap-3">
        <h1>{headings[tab]}</h1>{switcher}
      </div>
      {hasGenres && (
        <div className="mood-grid no-scrollbar" role="group" aria-label="Audio genres">
          {audioGenres.map(item => (
            <button key={item} className="mood-card" aria-pressed={filter === item}
              onClick={() => onGenre(item)}>{item}</button>
          ))}
        </div>
      )}
      {station && (
        <section className="audio-station">
          <Radio size={30} />
          <h2>{filter === "All" ? "All genres" : filter} radio</h2>
          <button className="liquid-glass-pill" disabled={!songs.length} onClick={playStation}>
            <Play size={14} fill="currentColor" /> Play station
          </button>
        </section>
      )}
      {!station && !search && filter === "All" && tab === "home" && recent.length > 0 && shelf("Recently played", recent)}
      {!station && albums.length > 0 && (
        <section className="audio-shelf">
          <h2>{search || hasGenres ? "Albums" : "Featured albums"}</h2>
          <div className="audio-covers no-scrollbar">
            {albums.map(album => (
              <button key={album.browseId} onClick={() => openAlbum(album)} aria-label={"Open album " + album.title}>
                <ArtworkImage src={album.thumbnail} alt="" className="w-full aspect-square" />
                <strong>{album.title}</strong><span>{album.artist}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="audio-shelf">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2>{search ? "Songs" : station ? "Station tracks" : "Trending songs"}</h2>
          <a href="https://audius.co/" target="_blank" rel="noreferrer" className="audio-credit">
            <Disc3 size={14} /> Music from Audius
          </a>
        </div>
        {data === undefined ? (
          <div role="status" className="py-6 text-secondary">Loading music…</div>
        ) : data === null ? (
          <div role="status" className="py-6 text-secondary">
            Audius is temporarily unavailable.{" "}
            <button className="underline" onClick={() => {setResult(undefined);setAttempt(n => n + 1);}}>Retry</button>
          </div>
        ) : songs.length ? (
          <div className="audio-song-list">
            <VirtualizedTrackList tracks={tab === "home" && !showAll ? songs.slice(0, 10) : songs} />
            {tab === "home" && songs.length > 10 && (
              <button aria-expanded={showAll} className="liquid-glass-pill mt-3 ml-2 rounded-full text-sm px-4 py-2 font-medium cursor-pointer"
                onClick={() => setShowAll(value => !value)}>
                {showAll ? "Show less" : "Show all " + songs.length + " songs"}
              </button>
            )}
          </div>
        ) : <p className="py-6 text-secondary">No audio-only songs found. Try another search or switch to YouTube.</p>}
      </section>
      {!station && filter === "All" && originals.length > 0 && shelf("Lumina Originals", originals)}
    </div>
  );
}
