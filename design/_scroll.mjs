import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";

const file = pathToFileURL(path.resolve("design/private-link-redesign.html")).href;
const browser = await chromium.launch({ channel: "chrome" });

async function scrollShot(name, viewport, y) {
  const page = await browser.newPage({ viewport });
  await page.goto(file);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/${name}.png` });
  console.log(name, await page.evaluate(() => ({
    y: window.scrollY,
    railTop: Math.round(document.querySelector(".rail").getBoundingClientRect().top),
    railBottom: Math.round(document.querySelector(".rail").getBoundingClientRect().bottom),
    docBottom: Math.round(document.querySelector(".document").getBoundingClientRect().bottom),
  })));
  await page.close();
}

await scrollShot("redesign-1280-scroll-1100", { width: 1280, height: 900 }, 1100);
await scrollShot("redesign-1280-scroll-2000", { width: 1280, height: 900 }, 2000);
await scrollShot("redesign-1280-scroll-2800", { width: 1280, height: 900 }, 2800);
await scrollShot("redesign-390-scroll-850", { width: 390, height: 844 }, 850);
await scrollShot("redesign-390-scroll-1500", { width: 390, height: 844 }, 1500);
await scrollShot("redesign-390-scroll-2400", { width: 390, height: 844 }, 2400);
await scrollShot("redesign-390-scroll-3500", { width: 390, height: 844 }, 3500);

await browser.close();
