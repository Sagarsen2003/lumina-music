import assert from "node:assert/strict";
import test from "node:test";
import { gainsAt, onlineGain, overlapSeconds, scheduleFade } from "../src/lib/audio-transition.ts";
import { setImmediate } from "node:timers/promises";
import { confirmSource, matchingSources, nextSource, preferredSource, rememberSearchSources }
  from "../src/lib/playback-sources.ts";
import {
  loadYtFallbackVideo, pauseYtFallback, seekYtFallback, stopYtFallback,
  setYtFallbackVolume, setYtTransitionGain, subscribeYtFallbackEvents, YT_STATE,
} from "../src/lib/yt-iframe-player.ts";

test("online fades follow playback time without fading the last song or short clips", () => {
  assert.equal(onlineGain(0, 180, 4, true), 0);
  assert.equal(onlineGain(2, 180, 4, true), 1);
  assert.equal(onlineGain(178, 180, 4, true), 1);
  assert.equal(onlineGain(179, 180, 4, true), onlineGain(1, 180, 4, true));
  assert.equal(onlineGain(180, 180, 4, true), 0);
  assert.equal(onlineGain(180, 180, 4, false), 1);
  assert.equal(onlineGain(0, 180, 0, true), 1);
  assert.equal(onlineGain(1, 6, 4, true), 1);
  assert.equal(onlineGain(1, Infinity, 4, true), 1);
});

test("equal-power fades align both gain ramps and leave room on short tracks", () => {
  assert.equal(overlapSeconds(12, 120, 6), 2);
  assert.equal(overlapSeconds(12, 9, 180), 3);
  assert.equal(overlapSeconds(4, 80, 60), 4);
  assert.equal(overlapSeconds(4, 80, NaN), 0);
  assert.deepEqual(gainsAt(0), [1, 0]);
  assert.deepEqual(gainsAt(1), [0, 1]);
  const param = () => ({
    values: [],
    cancelScheduledValues(t) { assert.equal(t, 7); },
    setValueAtTime(value, time) { this.values.push({ value, time }); },
    linearRampToValueAtTime(value, time) { this.values.push({ value, time }); },
  });
  const out = param();
  const incoming = param();
  scheduleFade(out, incoming, 7, 4);
  for (const [i, point] of out.values.entries()) {
    const other = incoming.values[i];
    assert.equal(point.time, other.time);
    assert.ok(Math.abs(point.value ** 2 + other.value ** 2 - 1) < 1e-6);
    if (i) assert.ok(point.value < out.values[i - 1].value);
  }
  assert.deepEqual(out.values.at(-1), { time: 11, value: 0 });
  assert.deepEqual(incoming.values.at(-1), { time: 11, value: 1 });
});

test("retry only matching recordings and remember a successful replacement", async () => {
  const track = { title: "Attention", artist: "Charlie Puth", durationSeconds: 212, videoId: "original" };
  const results = {
    songs: [
      track,
      { ...track, videoId: "cover", artist: "Different artist" },
      { ...track, videoId: "mix", title: "Attention (Remix)" },
      { ...track, videoId: "extended", durationSeconds: 360 },
      { ...track, videoId: "album" },
      { ...track, videoId: "single" },
    ],
    videos: [{ ...track, videoId: "video", title: "Charlie Puth - Attention (Audio)", artist: "CharliePuthVEVO", durationSeconds: 206 }],
  };
  assert.deepEqual(matchingSources(track, results), ["album", "single", "video"]);
  rememberSearchSources(results);
  const signal = new AbortController().signal;
  assert.equal(await nextSource(track, ["original", "album"], signal), "single");
  assert.equal(await nextSource(track, ["original", "album", "single"], signal), "video");
  assert.equal(preferredSource("original"), "original");
  confirmSource("original", "video");
  assert.equal(preferredSource("original"), "video");
  assert.equal(await nextSource(track, ["video"], signal), "original");
  assert.equal(preferredSource("original"), "original");
});

// Use a controlled player clock so the recovery tests do not need a network.
test("playback switching and recovery", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const tick = ms => t.mock.timers.tick(ms);
  const commands = [];
  const states = [];
  const errors = [];
  class Player {
    static instance;
    constructor(id, options) {
      this.events = options.events;
      Player.instance = this;
      queueMicrotask(() => this.events.onReady());
    }
    getIframe() { return null; }
    getVideoData() { return { video_id: this.id }; }
    getPlayerState() { return this.state; }
    getCurrentTime() { return this.position; }
    loadVideoById({ videoId, startSeconds }) {
      this.id = videoId;
      this.position = startSeconds;
      this.state = YT_STATE.UNSTARTED;
      commands.push(["load", videoId, startSeconds]);
    }
    seekTo(seconds) { this.position = seconds; this.send(YT_STATE.BUFFERING); }
    playVideo() { commands.push(["play", this.id]); }
    pauseVideo() { commands.push(["pause", this.id]); }
    stopVideo() { commands.push(["stop", this.id]); }
    setVolume(level) { this.volume = level; }
    mute() { this.muted = true; }
    unMute() { this.muted = false; }
    send(state) {
      this.state = state;
      this.events.onStateChange({ data: state });
    }
  }
  globalThis.window = { YT: { Player }, location: { origin: "http://localhost" }, setTimeout, clearTimeout };
  globalThis.document = { getElementById: () => ({}) };
  const unsubscribe = subscribeYtFallbackEvents({
    onStateChange: state => states.push(state),
    onError: code => errors.push(code),
  });
  t.after(() => {
    stopYtFallback();
    unsubscribe();
    delete globalThis.window;
    delete globalThis.document;
  });
  const load = videoId => loadYtFallbackVideo({ videoId, autoPlay: true });

  load("old");
  load("selected");
  await setImmediate();
  const player = Player.instance;
  assert.deepEqual(commands, [["load", "selected", 0]], "only the latest request starts");
  setYtFallbackVolume(0.6, false);
  setYtTransitionGain(0.5);
  assert.equal(player.volume, 30);
  setYtFallbackVolume(0.6, true);
  setYtTransitionGain(1);
  assert.equal(player.muted, true);
  setYtFallbackVolume(0.6, false);
  assert.equal(player.volume, 60);
  player.id = "old";
  player.send(YT_STATE.ENDED);
  player.events.onError({ data: 101 });
  assert.deepEqual(states, []);
  assert.deepEqual(errors, []);

  player.id = "selected";
  player.send(YT_STATE.PAUSED);
  tick(3000);
  assert.deepEqual(commands.at(-1), ["play", "selected"]);
  player.send(YT_STATE.BUFFERING);
  tick(5000);
  assert.deepEqual(commands.at(-1), ["load", "selected", 0]);
  player.send(YT_STATE.PLAYING);
  player.position = 4;
  tick(12000);
  assert.deepEqual(errors, []);
  assert.equal(commands.length, 3);

  player.send(YT_STATE.BUFFERING);
  tick(3000);
  tick(5000);
  assert.deepEqual(commands.at(-1), ["load", "selected", 4], "resume from last position");
  tick(12000);
  assert.deepEqual(errors, [-1], "one retry, then show manual retry");

  load("seek");
  player.send(YT_STATE.PLAYING);
  player.position = 12;
  seekYtFallback(201);
  seekYtFallback(206);
  tick(3000);
  tick(5000);
  assert.deepEqual(commands.at(-1), ["load", "seek", 12], "recover from an unplayable seek");
  player.send(YT_STATE.PLAYING);
  seekYtFallback(32);
  player.send(YT_STATE.PLAYING);
  player.position = 36;
  tick(3000);
  player.send(YT_STATE.BUFFERING);
  tick(3000);
  tick(5000);
  assert.deepEqual(commands.at(-1), ["load", "seek", 36], "discard old recovery point after a successful seek");

  load("paused");
  pauseYtFallback();
  tick(30000);
  assert.deepEqual(commands.at(-1), ["pause", "paused"]);
  load("blocked");
  player.events.onAutoplayBlocked();
  tick(30000);
  assert.deepEqual(commands.at(-1), ["load", "blocked", 0]);
  assert.equal(states.at(-1), YT_STATE.PAUSED);

  load("skip");
  tick(2000);
  load("latest");
  player.state = YT_STATE.PLAYING;
  player.position = 2;
  tick(3000);
  assert.equal(states.at(-1), YT_STATE.PLAYING, "recover a missing playback event");
  assert.deepEqual(commands.at(-1), ["load", "latest", 0]);
  load("switch to local");
  stopYtFallback();
  tick(30000);
  assert.deepEqual(commands.at(-1), ["stop", "switch to local"]);
  assert.deepEqual(errors, [-1]);
});
