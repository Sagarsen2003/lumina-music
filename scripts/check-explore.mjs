import assert from "node:assert/strict";

const base = new URL(process.argv[2] ?? "http://localhost:3000");

async function explore(query) {
  const url = new URL("/api/explore", base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, url.search);
  return response.json();
}

const main = await explore({ view: "main" });
const charts = main.moodsAndGenres.find(item => item.title === "Charts");
assert.equal(charts?.view, "charts", "Charts must use the dedicated destination");
const mood = main.moodsAndGenres.find(item => item.view === "mood");
assert.ok(mood?.params, "Expected at least one regular mood");

for (const query of [
  { view: charts.view },
  // Earlier versions sent this request for the tile under Moods and genres.
  { view: "mood", title: charts.title, params: charts.params },
]) {
  const data = await explore(query);
  assert.equal(data.view, "charts");
  assert.ok(data.trendingTracks.some(row => row.track?.videoId));
  console.log(query.view, "→ Charts:", data.trendingTracks.length, "songs");
}

const category = await explore({ view: mood.view, title: mood.title, params: mood.params });
assert.equal(category.view, "mood");
assert.ok(category.extraShelves.length || category.trendingTracks.length);
console.log("Mood:", category.title, "loaded");
