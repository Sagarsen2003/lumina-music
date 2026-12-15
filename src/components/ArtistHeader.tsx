"use client";

import Image from "next/image";
import { EllipsisVertical, ExternalLink, Link2, Play, Radio, Shuffle, X, ArrowLeft } from "lucide-react";
import { useRef, useState } from "react";
import type { CollectionPayload } from "@/lib/collection-cache";
import { useAudio } from "@/context/AudioContext";
import type { Track } from "@/types/music";
import type { CollectionTarget } from "./CollectionView";

interface ArtistHeaderProps {
  target: CollectionTarget;
  data: CollectionPayload | null;
  loading: boolean;
  onBack: () => void;
  onStartRadio: (track: Track) => void;
  onShowToast?: (message: string) => void;
}

export function ArtistHeader({ target, data, loading, onBack, onStartRadio, onShowToast }: ArtistHeaderProps) {
  const { playQueue, isShuffled, toggleShuffle } = useAudio();
  const about = useRef<HTMLDialogElement>(null);
  const actions = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState("");
  const tracks = data?.tracks ?? [];
  const id = data?.id || target.id;
  const channel = /^UC[\w-]{22}$/.test(id) ? id : null;
  const title = data?.title && data.title !== "Artist" ? data.title : target.title;
  const image = [data?.bannerUrl, data?.thumbnail, target.thumbnail, tracks[0]?.thumbnailHigh, tracks[0]?.thumbnail]
    .find((src): src is string => Boolean(src && !failed.includes(src)));
  const bio = data?.biography;
  const more = bio && bio.length > 140;
  const canPlay = tracks.length > 0;

  async function copyLink() {
    actions.current?.close();
    try {
      await navigator.clipboard.writeText(window.location.origin + "/artist/" + channel);
      onShowToast?.("Artist link copied");
    } catch {
      onShowToast?.("Couldn’t copy the artist link");
    }
  }

  return (
    <header className="artist-hero" aria-busy={loading}>
      {image && (
        <Image key={image} src={image} alt="" fill unoptimized loading="eager"
          fetchPriority="high" referrerPolicy="no-referrer"
          className="artist-photo" data-ready={loaded === image}
          onLoad={() => setLoaded(image)}
          onError={() => setFailed(previous => [...previous, image])} />
      )}
      <div className="artist-inner">
        <button type="button" aria-label="Back" title="Back" className="artist-back" onClick={onBack}>
          <ArrowLeft size={21} />
        </button>
        <div className="artist-info">
          <h1>{title}</h1>
          {data?.audience && <p className="artist-audience">{data.audience}</p>}
          {bio && (
            <div className="artist-summary tab-fade-in">
              <p>{bio}</p>
              {more && (
                <button type="button" aria-haspopup="dialog" aria-label={"More about " + title}
                  onClick={() => about.current?.showModal()}>More</button>
              )}
            </div>
          )}
          <div className="artist-actions">
            <button type="button" disabled={!canPlay} onClick={() => {
              if (!isShuffled) toggleShuffle();
              playQueue(tracks, Math.floor(Math.random() * tracks.length));
            }}>
              <Shuffle size={19} /> Shuffle
            </button>
            <button type="button" disabled={!canPlay} onClick={() => onStartRadio(tracks[0])}>
              <Radio size={20} /> Mix
            </button>
            {channel && (
              <a href={"https://www.youtube.com/channel/" + channel} target="_blank" rel="noreferrer"
                title="Subscribe on YouTube" aria-label={"Subscribe to " + title + " on YouTube"}>
                Subscribe {data?.subscribers && <span>{data.subscribers}</span>} <ExternalLink size={14} />
              </a>
            )}
            <button type="button" className="artist-options" aria-label="Artist options"
              aria-haspopup="dialog" onClick={() => actions.current?.showModal()}>
              <EllipsisVertical size={21} />
            </button>
          </div>
        </div>
      </div>
      <dialog ref={about} aria-labelledby="artist-about" className="playlist-editor liquid-glass-menu artist-dialog"
        onClick={e => { if (e.target === e.currentTarget) about.current?.close(); }}>
        <div>
          <button type="button" aria-label="Close biography" onClick={() => about.current?.close()}><X size={20} /></button>
          <h2 id="artist-about">{title}</h2>
          {data?.audience && <p className="text-muted">{data.audience}</p>}
          <p className="artist-bio">{bio}</p>
        </div>
      </dialog>
      <dialog ref={actions} aria-label="Artist options" className="playlist-editor liquid-glass-menu artist-dialog artist-menu"
        onClick={e => { if (e.target === e.currentTarget) actions.current?.close(); }}>
        <div>
          <button type="button" aria-label="Close artist options" onClick={() => actions.current?.close()}><X size={20} /></button>
          <h2>{title}</h2>
          <button type="button" disabled={!canPlay} onClick={() => {
            actions.current?.close();
            if (isShuffled) toggleShuffle();
            playQueue(tracks);
          }}><Play size={17} /> Play all</button>
          {channel && <>
            <button type="button" onClick={copyLink}><Link2 size={17} /> Copy artist link</button>
            <a href={"https://music.youtube.com/channel/" + channel} target="_blank" rel="noreferrer">
              <ExternalLink size={17} /> Open in YouTube Music
            </a>
          </>}
        </div>
      </dialog>
    </header>
  );
}
