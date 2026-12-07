import { measurementId } from "./analytics-config.js";

const productionOrigin = "https://codestories-eight.vercel.app";
const consent = document.getElementById("analyticsConsent");
const controls = document.getElementById("analyticsControls");
const status = document.getElementById("analyticsStatus");
const validId = /^G-[A-Z0-9]+$/.test(measurementId);
const privacyRequested = navigator.globalPrivacyControl === true
  || navigator.doNotTrack === "1" || navigator.doNotTrack === "yes"
  || window.doNotTrack === "1";

if (validId && location.origin === productionOrigin && !privacyRequested) {
  controls.hidden = false;
  let started = false;
  const disabledKey = `ga-disable-${measurementId}`;
  const cookieNames = ["_ga", `_ga_${measurementId.slice(2)}`];

  window[disabledKey] = true;
  consent.addEventListener("change", () => {
    window[disabledKey] = !consent.checked;
    if (!consent.checked) {
      for (const name of cookieNames) {
        document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax; Secure`;
      }
      status.textContent = "Analytics is off. Reloading also resets your choice.";
      return;
    }
    if (started) {
      status.textContent = "Analytics is on for this page only.";
      return;
    }
    started = true;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("js", new Date());
    gtag("config", measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: "none",
      cookie_expires: 0,
      page_location: `${productionOrigin}/`,
      page_referrer: "",
      page_title: "CodeStories",
      ignore_referrer: true
    });
    gtag("event", "page_view", {
      send_to: measurementId,
      page_location: `${productionOrigin}/`,
      page_referrer: "",
      page_title: "CodeStories"
    });
    const tag = document.createElement("script");
    tag.async = true;
    tag.referrerPolicy = "no-referrer";
    tag.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    tag.addEventListener("error", () => {
      window[disabledKey] = true;
      consent.checked = false;
      consent.disabled = true;
      status.textContent = "Analytics could not load and is off. Reload to try again.";
    });
    document.head.append(tag);
    status.textContent = "Analytics is on for this page only.";
  });
}
