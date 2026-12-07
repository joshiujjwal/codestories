import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const production = "https://codestories-eight.vercel.app";

async function interceptSite(page, measurementId) {
  const googleRequests = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "www.googletagmanager.com") {
      googleRequests.push(url.href);
      await route.fulfill({ contentType: "text/javascript", body: "" });
    } else if (url.origin === production) {
      const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      const contentType = path.endsWith(".js") ? "text/javascript"
        : path.endsWith(".css") ? "text/css" : "text/html";
      const body = path === "js/analytics-config.js" && measurementId !== undefined
        ? `export const measurementId = ${JSON.stringify(measurementId)};`
        : await readFile(new URL(`../${path}`, import.meta.url), "utf8");
      await route.fulfill({ contentType, body });
    } else {
      await route.abort();
    }
  });
  return googleRequests;
}

test("blank configuration keeps the real app usable and tracking disabled", async ({ page }) => {
  const requests = await interceptSite(page, "");
  await page.goto(production);
  await expect(page.getByRole("heading", { name: "Learn an algorithm by making its next decision." })).toBeVisible();
  await expect(page.locator("#analyticsControls")).toBeHidden();
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => window.dataLayer)).toBeUndefined();
});

test("configured consent queues one sanitized page view without sending Google traffic", async ({ page }) => {
  const requests = await interceptSite(page, "G-TESTONLY");
  await page.goto(`${production}/?email=private@example.com#/learn`);
  await page.locator("#analyticsControls summary").click();
  expect(requests).toEqual([]);
  await page.getByLabel("Allow Google Analytics for this page").check();
  await expect.poll(() => requests.length).toBe(1);
  const events = await page.evaluate(() => window.dataLayer.map((args) => Array.from(args)));
  expect(events.filter(([command]) => command === "event")).toEqual([
    ["event", "page_view", {
      send_to: "G-TESTONLY", page_location: `${production}/`,
      page_referrer: "", page_title: "CodeStories"
    }]
  ]);
  expect(JSON.stringify(events)).not.toContain("private@example.com");
  await page.getByRole("link", { name: "Quiz", exact: true }).click();
  expect(await page.evaluate(() => window.dataLayer.filter((args) => args[0] === "event").length)).toBe(1);
  await page.getByLabel("Allow Google Analytics for this page").uncheck();
  expect(await page.evaluate(() => window["ga-disable-G-TESTONLY"])).toBe(true);
});
