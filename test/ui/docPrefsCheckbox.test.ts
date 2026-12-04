import { assert } from "chai";
import {
  DOC_PREFS_URL,
  IO_AVAILABLE,
  IO_VALUE,
  NODE_IDS,
  isAcronymOn,
  isStyleSupported,
  parseVariantStyleIDs,
  shouldInject,
  startDocPrefsCheckbox,
  stopDocPrefsCheckbox,
  toDocPrefValue,
} from "../../src/ui/docPrefsCheckbox";

/**
 * The Document Preferences checkbox, in Zotero's real dialog.
 *
 * The running plugin injects the checkbox. This test bundle has its own copy
 * of the module (with its own, unstarted state); it is used for the pure
 * functions and for the cleanup code, which works from the DOM alone.
 */

const APA = "http://www.zotero.org/styles/apa";
const CHICAGO_AUTHOR_DATE = "http://www.zotero.org/styles/chicago-author-date";

const SUPPORTED = new Set([APA, CHICAGO_AUTHOR_DATE]);

async function waitFor<T>(
  check: () => T,
  message: string,
  timeout = 10000,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`Timed out: ${message}`);
    await Zotero.Promise.delay(50);
  }
}

/** An io object shaped like the one Session.prototype.setDocPrefs builds. */
function makeIO(extra: Record<string, unknown> = {}): any {
  const io: any = {
    primaryFieldType: "Field",
    secondaryFieldType: "Bookmark",
    showImportExport: false,
    style: APA,
    locale: "en-US",
    supportedNotes: ["footnotes", "endnotes"],
    useEndnotes: 0,
    fieldType: "Field",
    delayCitationUpdates: false,
    dontAskDelayCitationUpdates: false,
    automaticJournalAbbreviations: false,
    requireStoreReferences: false,
    [IO_AVAILABLE]: true,
    ...extra,
  };
  io.wrappedJSObject = io;
  return io;
}

const openWindows: Window[] = [];

/** Open the dialog the way Zotero.Integration.displayDialog does. */
async function openDialog(io: any): Promise<any> {
  const options = "chrome,centerscreen" + (Zotero.isLinux ? ",dialog=no" : "");
  const win = Services.ww.openWindow(
    null as any,
    DOC_PREFS_URL,
    "",
    options,
    io,
  ) as any;
  openWindows.push(win);
  await waitFor(
    () =>
      win.location.href === DOC_PREFS_URL &&
      win.document.readyState === "complete" &&
      win.isLoadedPromise,
    "dialog loaded",
  );
  await win.isLoadedPromise;
  return win;
}

async function waitForCheckbox(win: any): Promise<any> {
  const checkbox = await waitFor(
    () => win.document.getElementById(NODE_IDS.checkbox),
    "checkbox injected",
  );
  // Wait for the Fluent label, so the row is fully built.
  await waitFor(() => checkbox.label, "checkbox label");
  return checkbox;
}

async function closeDialog(win: any, button: "accept" | "cancel") {
  const dialog = win.document.querySelector("dialog");
  if (button === "accept") dialog.acceptDialog();
  else dialog.cancelDialog();
  await waitFor(() => win.closed, "dialog closed");
}

describe("Document Preferences checkbox", function () {
  this.timeout(60000);

  describe("pure logic", function () {
    it("maps io values to checkbox state", function () {
      assert.isTrue(isAcronymOn("on"));
      assert.isFalse(isAcronymOn("off"));
      assert.isFalse(isAcronymOn(undefined));
      assert.isFalse(isAcronymOn(true));
      assert.isFalse(isAcronymOn("ON"));
    });

    it("maps checkbox state to io values", function () {
      assert.equal(toDocPrefValue(true), "on");
      assert.equal(toDocPrefValue(false), "off");
    });

    it("injects only when the engine adapter says it is available", function () {
      assert.isTrue(shouldInject({ [IO_AVAILABLE]: true }));
      assert.isFalse(shouldInject({ [IO_AVAILABLE]: false }));
      assert.isFalse(shouldInject({ [IO_AVAILABLE]: "true" }));
      assert.isFalse(shouldInject({}));
      assert.isFalse(shouldInject(null));
    });

    it("reads style IDs from the variant manifest", function () {
      const ids = parseVariantStyleIDs(
        JSON.stringify({
          introVariable: "x",
          variants: { [APA]: { file: "apa.csl" } },
        }),
      );
      assert.deepEqual([...ids], [APA]);
      assert.throws(() => parseVariantStyleIDs("{}"));
      assert.throws(() => parseVariantStyleIDs("not json"));
    });

    it("reads the plugin's own manifest", async function () {
      const json = await Zotero.File.getContentsFromURLAsync(
        "chrome://zotacronym/content/styles/variants.json",
      );
      const ids = parseVariantStyleIDs(json);
      assert.isTrue(ids.has(APA));
    });

    it("checks style support", function () {
      assert.isTrue(isStyleSupported(APA, SUPPORTED));
      assert.isFalse(
        isStyleSupported("http://www.zotero.org/styles/ieee", SUPPORTED),
      );
      assert.isFalse(isStyleSupported(undefined, SUPPORTED));
    });
  });

  describe("in the real dialog", function () {
    let unsupportedStyle: string;

    before(async function () {
      await Zotero.Styles.init();
      if (!Zotero.Styles.get(APA)) this.skip();
      const other = Zotero.Styles.getVisible().find(
        (style: any) => !SUPPORTED.has(style.styleID),
      );
      assert.isOk(other, "an installed style without a variant");
      unsupportedStyle = other!.styleID;
    });

    afterEach(function () {
      for (const win of openWindows.splice(0)) {
        if (!win.closed) win.close();
      }
    });

    it("shows the checkbox with the document's value", async function () {
      for (const value of ["on", "off"]) {
        const win = await openDialog(makeIO({ [IO_VALUE]: value }));
        const checkbox = await waitForCheckbox(win);
        assert.equal(checkbox.checked, value === "on", value);
        assert.isFalse(checkbox.disabled);
        assert.equal(checkbox.getAttribute("native"), "true");
        assert.equal(checkbox.label, "Use acronyms for organization authors");
        const row = win.document.getElementById(NODE_IDS.row);
        assert.isTrue(row.classList.contains("advanced-row"));
        assert.equal(row.parentNode.classList[0], "advanced-body");
        const hint = win.document.getElementById(NODE_IDS.hint);
        assert.isTrue(hint.hidden);
        await closeDialog(win, "cancel");
      }
    });

    it("writes the new value on OK", async function () {
      for (const [before, after] of [
        ["off", "on"],
        ["on", "off"],
      ]) {
        const io = makeIO({ [IO_VALUE]: before });
        const win = await openDialog(io);
        const checkbox = await waitForCheckbox(win);
        checkbox.click();
        assert.equal(checkbox.checked, after === "on");
        assert.isFalse(win.isPristine, "Zotero sees the change");
        assert.equal(io[IO_VALUE], before, "unchanged until OK");
        await closeDialog(win, "accept");
        assert.equal(io[IO_VALUE], after);
        assert.equal(io.style, APA, "the dialog itself still works");
      }
    });

    it("writes off on OK for a new document without a value", async function () {
      const io = makeIO();
      const win = await openDialog(io);
      const checkbox = await waitForCheckbox(win);
      assert.isFalse(checkbox.checked);
      await closeDialog(win, "accept");
      assert.equal(io[IO_VALUE], "off");
    });

    it("leaves io unchanged on Cancel", async function () {
      const io = makeIO({ [IO_VALUE]: "off" });
      const win = await openDialog(io);
      const checkbox = await waitForCheckbox(win);
      checkbox.click();
      assert.isTrue(checkbox.checked);
      await closeDialog(win, "cancel");
      assert.equal(io[IO_VALUE], "off");
      assert.isFalse(io.style, "Zotero treats it as cancelled");
    });

    it("disables the checkbox for a style without a variant, keeping its value", async function () {
      const io = makeIO({ [IO_VALUE]: "on" });
      const win = await openDialog(io);
      const checkbox = await waitForCheckbox(win);
      const hint = win.document.getElementById(NODE_IDS.hint);
      const configurator = win.document.getElementById("style-configurator");

      configurator.style = unsupportedStyle;
      await waitFor(() => checkbox.disabled, "checkbox disabled");
      assert.isTrue(checkbox.checked);
      assert.isFalse(hint.hidden);
      await waitFor(() => hint.textContent, "hint text");
      assert.equal(hint.textContent, "Not available for this style");

      configurator.style = CHICAGO_AUTHOR_DATE;
      if (configurator.style === CHICAGO_AUTHOR_DATE) {
        await waitFor(() => !checkbox.disabled, "checkbox enabled");
        assert.isTrue(hint.hidden);
        configurator.style = unsupportedStyle;
        await waitFor(() => checkbox.disabled, "checkbox disabled again");
      }

      await closeDialog(win, "accept");
      assert.equal(io.style, unsupportedStyle);
      assert.equal(io[IO_VALUE], "on", "value kept");
    });

    it("starts disabled when the document's style has no variant", async function () {
      const win = await openDialog(
        makeIO({ style: unsupportedStyle, [IO_VALUE]: "on" }),
      );
      const checkbox = await waitForCheckbox(win);
      assert.isTrue(checkbox.disabled);
      assert.isTrue(checkbox.checked);
      assert.isFalse(win.document.getElementById(NODE_IDS.hint).hidden);
    });

    it("does not inject when the adapter is not available", async function () {
      for (const available of [false, undefined]) {
        const io = makeIO({ [IO_VALUE]: "on", [IO_AVAILABLE]: available });
        const win = await openDialog(io);
        // Give the plugin as long as it takes in the other tests.
        await Zotero.Promise.delay(1500);
        assert.isNull(win.document.getElementById(NODE_IDS.row));
        assert.isNull(win.document.getElementById(NODE_IDS.ftlLink));
        await closeDialog(win, "accept");
        assert.equal(io[IO_VALUE], "on");
      }
    });

    it("removes everything on shutdown and stops writing to io", async function () {
      const io = makeIO({ [IO_VALUE]: "off" });
      const win = await openDialog(io);
      const checkbox = await waitForCheckbox(win);
      assert.isOk(win.document.getElementById(NODE_IDS.ftlLink));
      checkbox.click();
      const heightWith = win.document.documentElement.clientHeight;

      // The test bundle's copy is not started, so this only does the DOM
      // cleanup that the plugin's onShutdown does for open dialogs.
      stopDocPrefsCheckbox();

      for (const id of Object.values(NODE_IDS)) {
        assert.isNull(win.document.getElementById(id), id);
      }
      assert.isAtMost(
        win.document.documentElement.clientHeight,
        heightWith,
        "dialog shrinks back",
      );
      await closeDialog(win, "accept");
      assert.equal(io[IO_VALUE], "off");
      assert.equal(io.style, APA);
    });

    it("adds the checkbox to a dialog that was already open at startup", async function () {
      const io = makeIO({ [IO_VALUE]: "on" });
      const win = await openDialog(io);
      await waitForCheckbox(win);
      stopDocPrefsCheckbox();
      assert.isNull(win.document.getElementById(NODE_IDS.row));

      // Start the test bundle's copy: it finds the open dialog.
      startDocPrefsCheckbox();
      try {
        const checkbox = await waitForCheckbox(win);
        assert.isTrue(checkbox.checked);
        assert.lengthOf(
          win.document.querySelectorAll(`#${NODE_IDS.row}`),
          1,
          "one row",
        );
      } finally {
        stopDocPrefsCheckbox();
      }
      assert.isNull(win.document.getElementById(NODE_IDS.row));
    });

    it("keeps the advanced options visible when ours is the only row", async function () {
      // Google Docs has no bookmark option, and APA has no journal
      // abbreviations, so Zotero would hide the whole section.
      const io = makeIO({
        [IO_VALUE]: "on",
        primaryFieldType: "Http",
        secondaryFieldType: "Http",
        fieldType: "Http",
      });
      const win = await openDialog(io);
      await waitForCheckbox(win);
      const section = win.document.querySelector(".advanced-options");
      assert.isFalse(section.hidden);
      stopDocPrefsCheckbox();
      const others = Array.from(
        section.querySelector(".advanced-body").childNodes,
      ) as any[];
      assert.equal(section.hidden, !others.some((elem) => !elem.hidden));
    });
  });
});
