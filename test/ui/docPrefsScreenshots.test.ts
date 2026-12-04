import { assert } from "chai";
import {
  DOC_PREFS_URL,
  IO_AVAILABLE,
  IO_VALUE,
  NODE_IDS,
} from "../../src/ui/docPrefsCheckbox";

/**
 * Saves light and dark screenshots of the Document Preferences dialog with
 * the checkbox, for a visual review. Runs only when the environment
 * variable ZOTACRONYM_SCREENSHOT_DIR names a directory to write to.
 */

const APA = "http://www.zotero.org/styles/apa";
const THEME_PREF = "browser.theme.toolbar-theme";

async function waitFor<T>(check: () => T, message: string): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() - start > 10000) throw new Error(`Timed out: ${message}`);
    await Zotero.Promise.delay(50);
  }
}

async function capture(win: any, file: string) {
  const doc = win.document;
  const width = win.innerWidth;
  const height = win.innerHeight;
  const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawWindow(win, 0, 0, width, height, "rgb(128,128,128)");
  const dataURL: string = canvas.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(dataURL.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  await IOUtils.write(file, bytes);
}

describe("Document Preferences checkbox screenshots", function () {
  this.timeout(120000);

  let dir: string;

  before(function () {
    dir = Services.env.get("ZOTACRONYM_SCREENSHOT_DIR");
    if (!dir) this.skip();
  });

  it("saves light and dark screenshots", async function () {
    const cases = [
      ["light", 1],
      ["dark", 0],
    ] as const;
    for (const [theme, value] of cases) {
      for (const style of [APA, "http://www.zotero.org/styles/ieee"]) {
        if (!Zotero.Styles.get(style)) continue;
        const name = `${theme}-${style === APA ? "available" : "unavailable"}`;
        await screenshot(dir, name, style, value);
      }
    }
  });
});

async function screenshot(
  dir: string,
  name: string,
  style: string,
  themeValue: number,
) {
  const hadPref = Services.prefs.prefHasUserValue(THEME_PREF);
  const oldPref = hadPref ? Services.prefs.getIntPref(THEME_PREF) : 0;
  Services.prefs.setIntPref(THEME_PREF, themeValue);
  const io: any = {
    primaryFieldType: "Field",
    secondaryFieldType: "Bookmark",
    style,
    locale: "en-US",
    supportedNotes: ["footnotes", "endnotes"],
    useEndnotes: 0,
    fieldType: "Field",
    [IO_VALUE]: "on",
    [IO_AVAILABLE]: true,
  };
  io.wrappedJSObject = io;
  const win = Services.ww.openWindow(
    null as any,
    DOC_PREFS_URL,
    "",
    "chrome,centerscreen,dialog=no",
    io,
  ) as any;
  try {
    await waitFor(
      () =>
        win.location.href === DOC_PREFS_URL &&
        win.document.readyState === "complete" &&
        win.isLoadedPromise,
      "dialog loaded",
    );
    await win.isLoadedPromise;
    const checkbox = await waitFor(
      () => win.document.getElementById(NODE_IDS.checkbox),
      "checkbox",
    );
    await waitFor(() => checkbox.label, "label");
    win.Zotero_File_Interface_Bibliography.toggleAdvancedOptions(false);
    await Zotero.Promise.delay(1000);
    await capture(win, PathUtils.join(dir, `${name}.png`));
    assert.isOk(checkbox.label);
  } finally {
    win.close();
    if (hadPref) Services.prefs.setIntPref(THEME_PREF, oldPref);
    else Services.prefs.clearUserPref(THEME_PREF);
  }
}
