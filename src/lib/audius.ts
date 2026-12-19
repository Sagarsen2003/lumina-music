import type { AlbumSummary, Track } from "@/types/music";

export const isAudius = (id: string) => /^audius:[A-Za-z0-9]{3,16}$/.test(id);
export const isAudioAlbum = (id: string) => /^audius-album:[1-9]\d{0,14}$/.test(id);
export const audioGenres = ["All", "Electronic", "Pop", "Hip-Hop/Rap", "R&B/Soul", "Rock", "Jazz", "Ambient", "Classical", "House", "Lo-Fi"];

export interface AudioResults {
  tracks: Track[];
  albums: AlbumSummary[];
}

// Only the public API can issue the short-lived stream redirect. Never store
// those media URLs in user libraries or serve audio from our own cache.
export function audiusStream(id: string) {
  if (!isAudius(id)) throw new Error("Invalid Audius track");
  return "https://api.audius.co/v1/tracks/" + id.slice(7) + "/stream?app_name=LuminaMusic";
}

export function audioArtwork(cid: string) {
  return "https://creatornode.audius.co/content/" + cid + "/480x480.jpg";
}

// Editorial album links. Resolve track lists and streaming permissions live.
export const featuredAlbums: AlbumSummary[] = [
  ["1593758371", "Movement II", "Petit Biscuit", "01K6MN7Z7323GFA8Y0W9H3T4N9"],
  ["35323", "YOU", "RAC", "QmVQ3c6fZprccAtkUoJKbxN92W9LeKhTpaSfDBU12LzijL"],
  ["348624588", "what is life?", "San Holo", "01JC1BHPFPQ869N7QCRT63KA9A"],
  ["1381298271", "Forevermore EP", "laxcity", "01JVHYVB8ZF7RXXTXMW0TK3B8D"],
  ["22725", "THE LOST TAPES VOL. 1", "Zeds Dead", "QmZnmNEXL37fwSsgeGyBpxQFDUrswjmpPXYWZ9qJLTuqPw"],
  ["127654", "Kinder Opposites", "laxcity", "QmR5UZkw9gQZPxsoJ2tMJV9v7BxfcgD4Q6Jq95WtuMxQQw"],
].map(([id, title, artist, cid]) => ({
  browseId: "audius-album:" + id, title, artist, thumbnail: audioArtwork(cid),
}));
