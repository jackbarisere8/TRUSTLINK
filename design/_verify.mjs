import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";

const file = pathToFileURL(path.resolve("design/private-link-redesign.html")).href;
const browser = await chromium.launch({ channel: "chrome" });

async function open(viewport, query = "") {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(`${file}${query}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  return { page, errors };
}

{
  const { page, errors } = await open({ width: 1280, height: 900 });
  const report = await page.evaluate(() => {
    const headings = [...document.querySelectorAll("h1, h2, h3")].map((h) => `${h.tagName} ${h.textContent.trim().slice(0, 40)}`);
    const current = [...document.querySelectorAll("[aria-current]")].map((n) => `${n.className}:${n.getAttribute("aria-current")}`);
    return {
      headings,
      current,
      railWidth: Math.round(document.querySelector(".rail").getBoundingClientRect().width),
      docWidth: Math.round(document.querySelector(".document").getBoundingClientRect().width),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  console.log("desktop report", report, errors);

  await page.locator(".rail [data-accept]").click();
  await page.locator(".check-row input").check();
  await page.locator("#accept-form button[type=submit]").click();
  await page.waitForTimeout(500);
  console.log("after accept", await page.evaluate(() => ({
    state: document.body.dataset.state,
    sealVisible: Boolean(document.querySelector(".seal") && document.querySelector(".seal").offsetParent),
    chip: document.querySelector(".chip-teal")?.textContent.trim(),
    toast: document.getElementById("toast-text").textContent,
    url: location.search,
    note: document.querySelector(".note p").textContent.trim().includes("before you accept"),
  })));
  await page.close();
}

{
  const { page, errors } = await open({ width: 1280, height: 900 }, "?state=expired");
  console.log("expired header", await page.evaluate(() => document.querySelector(".expiry").textContent), errors);
  await page.screenshot({ path: "test-results/redesign-1280-expired.png" });
  await page.close();
}

{
  const { page } = await open({ width: 390, height: 844 }, "?state=accepted");
  await page.screenshot({ path: "test-results/redesign-390-accepted-full.png", fullPage: true });
  await page.screenshot({ path: "test-results/redesign-390-accepted-viewport.png" });
  await page.close();
}

{
  const { page } = await open({ width: 390, height: 844 }, "?state=expired");
  await page.screenshot({ path: "test-results/redesign-390-expired-final.png" });
  await page.close();
}

{
  const { page } = await open({ width: 1280, height: 900 });
  await page.emulateMedia({ media: "print" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/redesign-1280-print.png", fullPage: true });
  console.log("print", await page.evaluate(() => ({
    header: getComputedStyle(document.querySelector(".site-head")).display,
    rail: getComputedStyle(document.querySelector(".rail")).display,
    bar: getComputedStyle(document.querySelector(".mobile-bar")).display,
    seal: getComputedStyle(document.querySelector(".seal")).display,
  })));
  await page.close();
}

await browser.close();
