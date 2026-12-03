import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";

const file = pathToFileURL(path.resolve("design/private-link-redesign.html")).href;
const browser = await chromium.launch({ channel: "chrome" });

async function shot(name, viewport, query = "", fullPage = false, beforeShot) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(`${file}${query}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  if (beforeShot) await beforeShot(page);
  await page.screenshot({ path: `test-results/${name}.png`, fullPage });
  console.log(name, await page.evaluate(() => ({
    w: document.documentElement.scrollWidth,
    h: document.documentElement.scrollHeight,
    cw: document.documentElement.clientWidth,
    sections: document.querySelectorAll(".record-section").length,
    state: document.body.dataset.state,
    view: document.body.dataset.view,
    dialog: document.getElementById("accept-dialog").open,
  })), errors.length ? errors : "");
  await page.close();
}

await shot("redesign-1280", { width: 1280, height: 900 });
await shot("redesign-1280-full", { width: 1280, height: 900 }, "", true);
await shot("redesign-390", { width: 390, height: 844 });
await shot("redesign-390-full", { width: 390, height: 844 }, "", true);
await shot("redesign-1280-accepted-full", { width: 1280, height: 900 }, "?state=accepted", true);
await shot("redesign-1280-provider", { width: 1280, height: 900 }, "?view=provider");
await shot("redesign-390-provider", { width: 390, height: 844 }, "?view=provider");
await shot("redesign-390-accepted", { width: 390, height: 844 }, "?state=accepted");
await shot("redesign-390-expired", { width: 390, height: 844 }, "?state=expired");
await shot("redesign-1280-dialog", { width: 1280, height: 900 }, "", false, async (page) => {
  await page.locator(".rail [data-accept]").click();
  await page.locator(".check-row input").check();
  await page.waitForTimeout(400);
});
await shot("redesign-390-dialog", { width: 390, height: 844 }, "", false, async (page) => {
  await page.locator(".mobile-bar [data-accept]").click();
  await page.locator(".check-row input").check();
  await page.waitForTimeout(400);
});
await shot("redesign-390-accepting", { width: 390, height: 844 }, "", false, async (page) => {
  await page.locator(".mobile-bar [data-accept]").click();
  await page.locator(".check-row input").check();
  await page.locator("#accept-form button[type=submit]").click();
  await page.waitForTimeout(700);
});

await browser.close();
