import assert from "node:assert/strict";

const base = new URL(process.argv[2] ?? "http://localhost:3000");

async function explore(query) {
  const url = new URL("/api/explore", base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, url.search);
  return response.json();
}

const [main, moods, releases, charts, podcasts] = await Promise.all(
  ["main", "moods", "new_releases", "charts", "podcasts"].map(view => explore({ view }))
);

function checkCards(data) {
  const cards = [...data.newAlbumsAndSingles, ...data.extraShelves.flatMap(s => s.items)];
  const rows = [...data.trendingTracks, ...data.newMusicVideos, ...data.popularEpisodes];
  assert.ok(rows.length + cards.length, data.title + " is empty");
  for (const card of cards) {
    const destination = card.track?.videoId || card.album?.browseId ||
      card.playlist?.playlistId || card.artist?.browseId;
    assert.ok(card.title && destination && destination === card.id, data.title + " / " + card.title);
    assert.ok(!card.id.startsWith("MPSP"), "Show browse ID used for playback");
  }
  for (const row of rows) {
    assert.ok(row.track?.title && row.track.videoId, data.title + " has an invalid track");
  }
}

for (const page of [main, releases, charts, podcasts]) checkCards(page);
assert.ok(releases.newAlbumsAndSingles.length && releases.newMusicVideos.length);
assert.ok(charts.trendingTracks.length && podcasts.popularEpisodes.length);
const tile = main.moodsAndGenres.find(item => item.title === "Charts");
assert.equal(tile?.view, "charts");
const legacy = await explore({ view: "mood", title: tile.title, params: tile.params });
assert.equal(legacy.view, "charts");
assert.ok(legacy.trendingTracks.length);
console.log("Explore, New releases, Charts, Podcasts and the legacy Charts link passed");

const categories = new Map();
for (const item of [...main.moodsAndGenres, ...moods.moodsAndGenres,
  ...moods.moodGroups.flatMap(group => group.items)]) {
  if (item.view === "charts") continue;
  assert.ok(item.view === "mood" && item.title && item.params);
  categories.set(item.params, item);
}
assert.ok(moods.moodsAndGenres.length && categories.size);
const remaining = [...categories.values()];
const failures = [];
// Limit concurrent upstream requests and report all failing destinations together.
async function checkCategories() {
  while (remaining.length) {
    const { view, params, title } = remaining.shift();
    try {
      const page = await explore({ view, params, title });
      assert.equal(page.view, view);
      checkCards(page);
    } catch (error) {
      failures.push(title + " — " + error.message);
    }
  }
}
await Promise.all(Array.from({ length: 3 }, checkCategories));
console.log(categories.size - failures.length + "/" + categories.size + " moods and genres passed");

const show = podcasts.extraShelves.flatMap(s => s.items)
  .find(card => card.playlist?.browseId?.startsWith("MPSP"));
assert.ok(show, "Expected a podcast show");
for (const id of [show.id, show.playlist.browseId]) {
  const url = new URL("/api/collection", base);
  url.search = new URLSearchParams({ type: "playlist", id }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
  assert.equal(response.status, 200, show.title);
  const collection = await response.json();
  assert.ok(collection.tracks?.some(track => track.videoId), show.title + " has no episodes");
  console.log("Podcast", id === show.id ? "playlist" : "legacy link", collection.tracks.length, "episodes");
}
assert.deepEqual(failures, []);
