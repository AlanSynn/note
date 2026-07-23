// Build/runtime environment flags shared across the app.
//
// The same React app ships two ways: the hosted web app (https://) and a Chrome
// extension that overrides the new-tab page (chrome-extension://). The File
// System Access directory picker is unreliable from chrome-extension:// pages
// (it can hang), so Browser mode routes to the hosted web app there instead of
// calling showDirectoryPicker. Detection is runtime (location.protocol), so a
// single bundle serves both contexts with no build flag.

export const IS_EXTENSION =
  typeof location !== "undefined" && location.protocol === "chrome-extension:";

// Where the full web app lives (used to hand off local-vault editing, which the
// extension can't do reliably). Keep in sync with README + the live deploy URL.
export const HOSTED_APP_URL = "https://alansynn.com/note/";
