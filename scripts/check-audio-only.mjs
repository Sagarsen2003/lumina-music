import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium, webkit } = createRequire(import.meta.url)("playwright-core");
const base = new URL(process.argv[2] || "http://localhost:3000");
const profiles = {
  desktop: [1440, 900, chromium], phone: [390, 844, chromium],
  ipad: [820, 1180, chromium], "web-ipad": [820, 1180, webkit],
};
const file = fileURLToPath(new URL("../public/audio/afterglow.mp3", import.meta.url));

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
    if (["localhost", "127.0.0.1"].includes(base.hostname)) {
      await page.route("**/api/stream?mode=capabilities", r => r.fulfill({
        json: { directStreamAvailable: false, collectionStreamAvailable: true },
      }));
    }
    const tap = target => touch ? target.tap() : target.click();
    const button = (name, root = page) => root.getByRole("button", {name, exact: true});
    const main = page.locator("main:not([inert])");
    const nav = name => tap(button(name, page.locator(".music-header > .music-nav")));
    const noVideo = async () => {
      assert.equal(await page.locator('video, iframe[src*="youtube"], #youtube-dock, .np-source, .video-strip, .video-rail, .np-music-link').count(), 0);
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
    await page.locator(".np-retry").waitFor();
    console.log(profile, "song artwork passed");
    if (engine !== webkit || process.platform !== "win32") {
      step = "pair audio and play";
      const chooser = page.waitForEvent("filechooser");
      await tap(page.locator(".np-retry"));
      await (await chooser).setFiles(file);
      await playing();
      await page.locator(".np-retry").waitFor({state:"detached"});
      await collapse();
      step = "persisted local audio";
      await page.reload({waitUntil: "domcontentloaded"});
      await nav("Library");
      await tap(main.getByText("Downloads & Imports", {exact:true}).first());
      await tap(button("Play offline", main));
      await playing();
      console.log(profile, "paired audio survives reload");
      if (!await search.isVisible()) await nav("Search");
      await search.fill("Charlie Puth");
    } else {
      await collapse();
    }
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
  } catch (error) {
    console.error(profile, step, error.message.slice(0, 420));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

const requested = process.argv.slice(3);
await Promise.all((requested.length ? requested : ["desktop", "phone", "ipad"]).map(check));
