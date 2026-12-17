import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium, webkit } = createRequire(import.meta.url)("playwright-core");
const base = new URL(process.argv[2] || "http://localhost:3000");
if (process.env.CAPTURE) await mkdir("out", { recursive: true });
const profiles = [
  ["desktop", 1440, 900, chromium],
  ["phone", 390, 844, chromium],
  ["ipad", 820, 1180, chromium],
  ["web-phone", 390, 844, webkit],
  ["web-ipad", 820, 1180, webkit],
  ["landscape", 1180, 820, webkit],
];

async function check([profile, width, height, engine]) {
  const touch = profile !== "desktop";
  const browser = await engine.launch(engine === chromium
    ? { channel: "chrome", args: ["--mute-audio"] } : {});
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: touch, isMobile: touch,
    serviceWorkers: "allow",
  });
  const errors = [];
  // Observe real playback events from the two detached audio elements.
  await page.addInitScript(() => {
    window.testDecks = [];
    window.handoffs = [];
    const NativeAudio = window.Audio;
    window.Audio = class extends NativeAudio {
      constructor(...args) {
        super(...args);
        window.testDecks.push(this);
        this.addEventListener("playing", () => {
          const previous = window.testDecks.find(deck => deck !== this && !deck.paused);
          window.handoffs.push({
            src: this.src,
            overlap: previous ? previous.duration - previous.currentTime : 0,
            time: performance.now(),
          });
        });
        const stopped = () => { window.lastEnd ??= performance.now(); };
        this.addEventListener("ended", stopped);
        this.addEventListener("pause", stopped);
      }
    };
  });
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(30000);
  const main = page.locator("main:not([inert])");
  const btn = (name, root = main) => root.getByRole("button", { name, exact: true });
  const tap = target => touch ? target.tap() : target.click();
  const nav = name => tap(btn(name, page.locator(".music-header > .music-nav")));
  const heading = name => main.getByRole("heading", { name, exact: true }).first().waitFor();
  const text = name => main.getByText(name, { exact: true }).first();
  const search = page.getByPlaceholder("Search music");
  const rows = main.locator("[data-track-row]");
  const checkLayout = async label => {
    if (process.env.CAPTURE) await page.waitForTimeout(480);
    const overflow = await main.evaluate(el => el.scrollWidth - el.clientWidth);
    if (overflow > 2) errors.push(label + " overflow " + overflow);
    if (process.env.CAPTURE) await page.screenshot({path:"out/" + profile + "-" + label + ".png"});
  };
  const step = async (label, action) => {
    if (process.env.SWITCH_ONLY && !["playback", "transitions"].includes(label)) return;
    try {
      await action();
      console.log(profile, label, "passed");
    } catch (error) {
      const reason = error.message.slice(0, 260);
      console.error(profile, label, reason, (await main.innerText({ timeout: 1500 }).catch(()=>"")).slice(0, 130));
      errors.push(label + ": " + reason);
      if (process.env.CAPTURE) await page.screenshot({ path: "out/" + profile + "-" + label + "-error.png" }).catch(()=>{});
      await page.keyboard.press("Escape");
    }
  };

  try {
    if (process.env.CHECK_VIDEO && ["localhost", "127.0.0.1"].includes(base.hostname)) {
      await page.route("**/api/stream?mode=capabilities", route => route.fulfill({
        json: { directStreamAvailable: false, collectionStreamAvailable: true },
      }));
    }
    await page.goto(base.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    await btn("Sign in with Google and settings", page).waitFor({timeout: 45000});
    if (process.env.CHECK_VIDEO) {
      // Exercise embedded playback even when running with a local audio server.
      const panel = page.locator("#youtube-dock");
      const expanded = page.locator(".now-playing-view");
      const noVideo = async () => {
        await panel.waitFor({state:"hidden"});
        assert.equal(await page.locator(".video-strip:visible, .video-rail:visible, .np-source:visible").count(), 0);
      };
      const playing = async () => {
        await panel.locator("iframe").waitFor({state:"visible"});
        const position = await page.getByLabel("Seek audio position").first().inputValue();
        await page.waitForFunction(start =>
          Number(document.querySelector("input[aria-label='Seek audio position']")?.value) > start + 0.5,
          Number(position), {timeout:25000});
      };
      await noVideo();
      await nav("Radio");
      await tap(btn("Listen Now"));
      await playing();
      await tap(btn("Expand Now Playing", page));
      await btn("Collapse", expanded).waitFor();
      assert.equal(await expanded.locator('a[href*="music.youtube.com/watch"]').count(), 0);
      await tap(btn("Pause", expanded));
      await noVideo();
      await expanded.locator(".np-face").waitFor();
      await tap(btn("Play", expanded));
      await playing();
      await expanded.locator(".np-source").waitFor();
      await tap(btn("Collapse", expanded));
      await expanded.waitFor({state:"detached"});
      await tap(btn("Pause", page));
      await noVideo();
      await tap(btn("Play", page).first());
      await playing();
      await nav("Library");
      await tap(text("Downloads & Imports"));
      await tap(btn("Play all"));
      await btn("Pause Afterglow", main.locator(".originals-list")).waitFor();
      await noVideo();
      assert.deepEqual(errors, []);
      console.log(profile, "video visibility, pause, resume, header and switch to Originals passed");
      return;
    }
    await step("home", async () => {
      await heading("Home");
      await heading("Speed Dial");
      await checkLayout("home");
      await tap(btn("Focus"));
      await heading("Focus Quick Picks");
      await checkLayout("focus");
      await tap(main.locator(".liquid-glass-card").first().locator("span.truncate").first());
      await tap(btn("Back"));
      await heading("Focus Quick Picks");
      await tap(btn("Reset to All"));
      await heading("Speed Dial");
    });
    await step("radio", async () => {
      await nav("Radio");
      await btn("Listen Now").waitFor();
      await checkLayout("radio");
      assert.ok(await main.locator("section").count() >= 1);
      await tap(btn("Listen Now"));
      await btn("Expand Now Playing", page).waitFor();
      await tap(btn("Quick Mix"));
      await tap(btn("Queue & Up Next", page));
      const drawer = page.getByRole("dialog", { name: "Up Next Queue" });
      await drawer.getByTitle("Remove from queue").first().waitFor();
      assert.ok(await drawer.getByTitle("Remove from queue").count() >= 7);
      await tap(btn("Close Queue", page));
    });
    await step("search", async () => {
      if (!await search.isVisible()) await nav("Search");
      await search.fill("Charlie Puth");
      await heading("Songs");
      await checkLayout("search");
      for (const filter of ["Videos", "Artists", "Albums", "Featured playlists", "Songs"]) {
        await tap(btn(filter));
        await heading(filter);
        const first = main.locator("section [role=button], section [data-track-row]").first();
        await first.waitFor();
        if (filter === "Artists") {
          await tap(first);
          await tap(btn("Back"));
          await main.locator("button[aria-pressed=true]").filter({hasText:"Artists"}).waitFor();
        }
      }
      await rows.first().waitFor();
      await checkLayout("songs");
      await tap(btn("Like Song", rows.first()));
      await tap(btn("LIBRARY"));
      await heading("Songs from your library");
      await tap(btn("Remove from Liked Songs", rows.first()));
      await tap(btn("Clear search", page));
      assert.equal(await search.inputValue(), "");
    });
    await step("library", async () => {
      await nav("Library");
      await heading("Library & Downloads");
      await checkLayout("library");
      await tap(btn("New Playlist"));
      await page.getByPlaceholder(/Midnight Synth/).fill("Test mix");
      await tap(btn("Create"));
      await heading("Test mix");
      await tap(btn("Rename"));
      await page.getByLabel("Edit playlist name").fill("Sunrise test");
      await tap(btn("Confirm playlist name"));
      await heading("Sunrise test");
      await nav("Library");
      await tap(text("Downloads & Imports"));
      await heading("Lumina Originals");
      await checkLayout("downloads");
      await tap(btn("Like Song", rows.first()));
      for (const title of ["Afterglow", "Blue Hour"]) {
        await tap(btn("More options for " + title));
        await tap(btn("Sunrise test", page.getByRole("menu")));
      }
      await nav("Library");
      await tap(text("Sunrise test"));
      await heading("Sunrise test");
      await rows.nth(1).waitFor();
      await checkLayout("playlist");
      await tap(main.getByTitle("Move down").first());
      await btn("Play Blue Hour", rows.first()).waitFor();
      await tap(main.getByTitle("Remove from playlist").first());
      await btn("Play Afterglow", rows.first()).waitFor();
      await rows.nth(1).waitFor({state:"detached"});
      await nav("Library");
      await tap(text("Liked Songs"));
      await heading("Liked Songs");
      await btn("Play Afterglow", rows.first()).waitFor();
      await checkLayout("likes");
    });
    await step("local-search", async () => {
      await nav("Library");
      await tap(text("Downloads & Imports"));
      await heading("Lumina Originals");
      const originals = main.locator(".originals-list");
      await tap(btn("Download for offline playback", originals).nth(2));
      await btn("Remove download", originals).waitFor();
      if (!await search.isVisible()) await nav("Search");
      await search.focus();
      await tap(btn("LIBRARY"));
      await search.fill("Daybreak");
      await btn("Play Daybreak").waitFor();
      if (engine === chromium) {
        await page.context().setOffline(true);
        try {
          await tap(btn("Play Daybreak"));
          await btn("Pause Daybreak").waitFor();
          await page.waitForFunction(() => Number(document.querySelector("input[aria-label='Seek audio position']")?.value) > 1);
          await tap(btn("Pause Daybreak"));
        } finally {
          await page.context().setOffline(false);
        }
      }
      await nav("Library");
      await tap(text("Downloads & Imports"));
      await tap(btn("Remove download", originals));
      await btn("Download for offline playback", originals).nth(2).waitFor();
      if (engine === webkit && process.platform === "win32") {
        console.log(profile, "local import not tested on the Windows WebKit port");
        return;
      }
      await page.getByLabel("Select audio files").setInputFiles({
        name:"Lumina test import.mp3", mimeType:"audio/mpeg",
        buffer:await readFile(new URL("../public/audio/afterglow.mp3", import.meta.url)),
      });
      await text("Lumina test import").waitFor();
      if (!await search.isVisible()) await nav("Search");
      await search.focus();
      await tap(btn("LIBRARY"));
      await search.fill("Lumina test import");
      await text("Lumina test import").waitFor();
      await tap(btn("Play Lumina test import"));
      await btn("Pause Lumina test import").waitFor();
      await page.waitForFunction(() => Number(document.querySelector("input[aria-label='Seek audio position']")?.value) > 1);
      await search.fill("Sunrise test");
      await tap(text("Sunrise test"));
      await heading("Sunrise test");
    });
    await step("playback", async () => {
      await nav("Library");
      await tap(text("Downloads & Imports"));
      await tap(btn("Play all"));
      const originals = main.locator(".originals-list");
      const advancing = async title => {
        await btn("Pause " + title, originals).waitFor();
        const position = await page.getByLabel("Seek audio position").first().inputValue();
        await page.waitForFunction(start =>
          Number(document.querySelector("input[aria-label='Seek audio position']")?.value) > start + 0.6,
          Number(position), { timeout: 12000 });
      };
      await advancing("Afterglow");
      await tap(btn("Next Track", page));
      await advancing("Blue Hour");
      await tap(btn("Pause", page));
      await btn("Play Blue Hour", originals).waitFor();
      await tap(btn("Play", page).first());
      await advancing("Blue Hour");

      // Rapid changes should leave just the final selection playing.
      await tap(btn("Play Afterglow", originals));
      await tap(btn("Next Track", page));
      await tap(btn("Next Track", page));
      await advancing("Daybreak");
      await tap(btn("Expand Now Playing", page));
      await btn("Collapse", page).waitFor();
      await tap(btn("Collapse", page));
      await page.locator(".now-playing-view").waitFor({ state:"detached" });
      await nav("Library");
      await heading("Recently Played");
    });
    await step("transitions", async () => {
      await nav("Library");
      await tap(text("Downloads & Imports"));
      await heading("Lumina Originals");
      const originals = main.locator(".originals-list");
      const dialog = page.getByRole("dialog", { name: "Audio Engine and 10-Band EQ" });
      const range = (locator, value) => locator.evaluate((input, target) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, target);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, value);
      const nearEnd = async seconds => {
        await page.waitForFunction(() => window.testDecks.filter(d => d.readyState >= 2).length >= 2);
        const slider = page.getByLabel("Seek audio position").first();
        const duration = Number(await slider.getAttribute("max"));
        await page.evaluate(() => { window.handoffs = []; window.lastEnd = null; });
        await range(slider, duration - seconds);
      };
      const overlap = id => page.evaluate(track => {
        const entry = window.handoffs.find(e => e.src.includes(track));
        if (!entry) throw Error("Missing playing event for " + track);
        return entry.overlap || (window.lastEnd ? (window.lastEnd - entry.time) / 1000 : 0);
      }, id);
      await tap(btn("Audio effects"));
      await tap(btn("Crossfade", dialog));
      const duration = dialog.getByLabel("Song crossfade duration in seconds");
      await range(duration, 2);
      assert.equal(await duration.inputValue(), "2");
      if (process.env.CAPTURE) await checkLayout("crossfade");
      await tap(btn("Close Equalizer", dialog));
      await tap(btn("Play all"));
      await btn("Pause Afterglow", originals).waitFor();
      await nearEnd(3.5);
      await btn("Pause Blue Hour", originals).waitFor({ timeout: 9000 });
      const mixed = await overlap("blue-hour");
      console.log(profile, "crossfade overlap (seconds)", mixed);
      assert.ok(mixed > 1.4 && mixed < 2.3);
      await page.waitForFunction(() => window.testDecks.filter(d => !d.paused).length === 1);
      await tap(btn("Audio effects"));
      await tap(btn("Gapless", dialog));
      await tap(btn("Close Equalizer", dialog));
      await nearEnd(1.6);
      await btn("Pause Daybreak", originals).waitFor({ timeout: 8000 });
      // In WebKit currentTime may be zero between the final frame and ended.
      // Measure the actual incoming playing and outgoing pause/ended events.
      await page.waitForFunction(() => window.lastEnd !== null, null, { timeout: 3000 });
      const delta = await page.evaluate(() => {
        const next = window.handoffs.find(e => e.src.includes("daybreak"));
        return (window.lastEnd - next.time) / 1000;
      });
      console.log(profile, "gapless handoff (ms)", Math.round(delta * 1000));
      assert.ok(Math.abs(delta) < 0.15);
      await tap(btn("Pause", page));
      await page.waitForFunction(() => window.testDecks.every(d => d.paused));
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

const requested = process.argv.slice(3);
const selected = profiles.filter(([name]) => !requested.length || requested.includes(name));
assert.ok(selected.length);
const checks = [];
for (let i = 0; i < selected.length; i += 3) {
  checks.push(...await Promise.allSettled(selected.slice(i, i + 3).map(check)));
}
for (const result of checks) {
  if (result.status === "rejected") {
    console.error(result.reason.message.slice(0, 800));
    process.exitCode = 1;
  }
}
