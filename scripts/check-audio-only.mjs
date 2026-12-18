import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium, webkit } = createRequire(import.meta.url)("playwright-core");
const base = new URL(process.argv[2] || "http://localhost:3000");
const profiles = {
  desktop: [1440, 900, chromium], phone: [390, 844, chromium],
  ipad: [820, 1180, chromium], "web-ipad": [820, 1180, webkit],
};

async function check(profile) {
  const [width, height, engine] = profiles[profile];
  const touch = profile !== "desktop";
  const browser = await engine.launch(engine === chromium ? { channel: "chrome", args: ["--mute-audio"] } : {});
  let step = "startup";
  try {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", req => {
      if (/youtube(?:-nocookie)?\.com\/(embed\/|iframe_api|player_api)/.test(req.url())) errors.push(req.url());
    });
    const tap = target => touch ? target.tap() : target.click();
    const button = (name, root = page) => root.getByRole("button", {name, exact: true});
    const main = page.locator("main:not([inert])");
    const nav = name => tap(button(name, page.locator(".music-header > .music-nav")));
    const noVideo = async () => {
      assert.equal(await page.locator('video, iframe[src*="youtube"], #youtube-dock, .np-source, .video-strip, .video-rail, .np-music-link').count(), 0);
      assert.equal(await page.getByText("Choose audio file", {exact: true}).count(), 0);
      assert.equal(await page.locator('input[aria-label="Choose audio for this song"]').count(), 0);
      assert.deepEqual(errors, []);
    };
    const playing = async () => {
      await page.waitForFunction(() => Number(document.querySelector('[aria-label="Seek audio position"]')?.value) > 0.5);
      await noVideo();
    };
    const cover = async () => {
      await tap(button("Expand Now Playing"));
      await page.waitForFunction(() => Array.from(document.querySelectorAll(".np-face img")).some(img => img.naturalWidth > 0));
      await noVideo();
    };
    const collapse = async () => {
      await tap(button("Collapse"));
      await page.locator(".now-playing-view").waitFor({state: "detached"});
    };
    step = "album demo";
    await page.goto(new URL("/originals", base).href, { waitUntil: "domcontentloaded" });
    await tap(button("Play", main).first());
    const player = page.locator(".now-playing-view");
    await player.locator(".np-face img").first().waitFor();
    await playing();
    const capture = async name => {
      if (!process.env.CAPTURE_ORIGINALS || profile !== "desktop") return;
      await page.mouse.move(1, 1);
      await page.waitForTimeout(1100);
      await page.screenshot({path: "docs/screenshots/originals-" + name + ".jpg", quality: 88});
    };
    await capture("player");
    await tap(button("Related", player));
    await player.locator(".np-panel").getByText("Blue Hour", {exact:true}).first().waitFor();
    await capture("related");
    await tap(button("Next Track", player));
    await player.locator(".np-face img[src*='blue-hour']").first().waitFor();
    await playing();
    console.log(profile, "direct album playback, Related and Next passed");

    await page.goto(base.href, { waitUntil: "domcontentloaded" });
    await button("Sign in with Google and settings").waitFor();
    await noVideo();
    step = "catalog song";
    const search = page.getByPlaceholder("Search music");
    if (!await search.isVisible()) await nav("Search");
    await search.fill("Charlie Puth");
    await tap(button("Songs"));
    await tap(main.locator("[data-track-row]").first().locator("button").first());
    await cover();
    console.log(profile, "catalog song artwork passed");
    await collapse();
    step = "album";
    await tap(button("Albums"));
    await tap(main.locator('[role="button"]').filter({has: page.locator("img")}).first().locator("img").first());
    await tap(button("Play", main).first());
    await cover();
    await collapse();
    await nav("Library");
    step = "Originals";
    await tap(main.getByText("Downloads & Imports", {exact:true}).first());
    await tap(button("Play all", main));
    await button("Pause Afterglow", main).waitFor();
    await playing();
    await cover();
    await collapse();
    await tap(button("Next Track"));
    await button("Pause Blue Hour", main).waitFor();
    await playing();
    console.log(profile, "album, Originals and Next passed without video");

    if (profile === "ipad") {
      step = "simulated album failures";
      let attempts = 0;
      await page.route("**/api/album/lumina-originals", route => {
        attempts++;
        return attempts <= 2 ? route.fulfill({status: 503}) : route.continue();
      });
      await page.goto(new URL("/originals", base).href, {waitUntil: "domcontentloaded"});
      await button("Retry album", main).waitFor();
      assert.equal(attempts, 2);
      await tap(button("Retry album", main));
      await tap(button("Play", main).first());
      await playing();
      console.log(profile, "automatic retry and manual album recovery passed");
    }
  } catch (error) {
    console.error(profile, step, error.message.slice(0, 420));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

const requested = process.argv.slice(3);
await Promise.all((requested.length ? requested : ["desktop", "phone", "ipad"]).map(check));
