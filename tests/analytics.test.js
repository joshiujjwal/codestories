import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = (await readFile(new URL("../js/analytics.js", import.meta.url), "utf8"))
  .replace('import { measurementId } from "./analytics-config.js";', "");
const production = "https://codestories-eight.vercel.app";

function setup({ measurementId = "G-TESTONLY", origin = production, navigator = {}, doNotTrack } = {}) {
  const scripts = [];
  const cookies = [];
  const controls = { hidden: true };
  const status = {};
  const consent = { checked: false, addEventListener: (_, listener) => { consent.change = listener; } };
  const document = {
    getElementById: (id) => ({ analyticsControls: controls, analyticsConsent: consent, analyticsStatus: status })[id],
    createElement: () => ({ addEventListener: (_, listener) => { document.tagError = listener; } }),
    head: { append: (tag) => scripts.push(tag) },
    set cookie(value) { cookies.push(value); }
  };
  const window = { doNotTrack };
  vm.runInNewContext(source, {
    measurementId, document, window, navigator,
    location: { origin, href: `${origin}/private?email=private@example.com#/private-notes` }
  });
  return {
    controls, status, consent, scripts, cookies, window, document,
    toggle(checked) { consent.checked = checked; consent.change(); },
    commands() { return (window.dataLayer || []).map((args) => Array.from(args)); }
  };
}

test("unconfigured, invalid, noncanonical and privacy-requested visits never initialize analytics", () => {
  for (const options of [
    { measurementId: "" }, { measurementId: "invalid" },
    { origin: "http://codestories-eight.vercel.app" },
    { origin: "https://preview-codestories.vercel.app" },
    { origin: "http://localhost:4173" },
    { navigator: { globalPrivacyControl: true } },
    { navigator: { doNotTrack: "1" } },
    { navigator: { doNotTrack: "yes" } },
    { doNotTrack: "1" }
  ]) {
    const app = setup(options);
    assert.equal(app.controls.hidden, true);
    assert.equal(app.consent.change, undefined);
    assert.equal(app.scripts.length, 0);
    assert.equal(app.commands().length, 0);
    assert.equal(app.cookies.length, 0);
  }
});

test("configured production still requires explicit nonpersistent consent", () => {
  const app = setup();
  assert.equal(app.controls.hidden, false);
  assert.equal(app.scripts.length, 0);
  assert.equal(app.window["ga-disable-G-TESTONLY"], true);
  app.toggle(true);
  assert.equal(app.scripts.length, 1);
  assert.equal(app.scripts[0].src, "https://www.googletagmanager.com/gtag/js?id=G-TESTONLY");
  assert.equal(app.window["ga-disable-G-TESTONLY"], false);
  assert.equal(setup().scripts.length, 0);
});

test("page-view payload is fixed and excludes URL secrets, referrer and advertising", () => {
  const app = setup();
  app.toggle(true);
  const commands = JSON.parse(JSON.stringify(app.commands()));
  const config = commands.find(([command]) => command === "config")[2];
  assert.equal(config.send_page_view, false);
  assert.equal(config.allow_google_signals, false);
  assert.equal(config.allow_ad_personalization_signals, false);
  assert.equal(config.cookie_domain, "none");
  assert.equal(config.cookie_expires, 0);
  assert.deepEqual(commands.find(([command]) => command === "consent"), [
    "consent", "default", {
      analytics_storage: "granted", ad_storage: "denied",
      ad_user_data: "denied", ad_personalization: "denied"
    }
  ]);
  assert.deepEqual(commands.find(([command]) => command === "event"), [
    "event", "page_view", {
      send_to: "G-TESTONLY", page_location: `${production}/`,
      page_referrer: "", page_title: "CodeStories"
    }
  ]);
  assert.equal(config.page_location, `${production}/`);
  assert.equal(config.page_referrer, "");
  assert.equal(JSON.stringify(commands).includes("private"), false);
});

test("withdrawal disables analytics, clears only GA cookies, and re-enabling does not duplicate views", () => {
  const app = setup();
  app.toggle(true);
  app.toggle(false);
  assert.equal(app.window["ga-disable-G-TESTONLY"], true);
  assert.deepEqual(app.cookies, [
    "_ga=; Max-Age=0; Path=/; SameSite=Lax; Secure",
    "_ga_TESTONLY=; Max-Age=0; Path=/; SameSite=Lax; Secure"
  ]);
  app.toggle(true);
  assert.equal(app.scripts.length, 1);
  assert.equal(app.commands().filter(([command]) => command === "event").length, 1);
});

test("tag loading failure is visible and disables analytics", () => {
  const app = setup();
  app.toggle(true);
  app.document.tagError();
  assert.equal(app.window["ga-disable-G-TESTONLY"], true);
  assert.equal(app.consent.checked, false);
  assert.equal(app.consent.disabled, true);
  assert.match(app.status.textContent, /could not load/);
});
