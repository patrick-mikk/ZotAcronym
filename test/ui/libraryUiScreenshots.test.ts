import { config } from "../../package.json";

/**
 * Saves light and dark screenshots of the item pane's Author Acronyms
 * section and the settings pane, for a visual review. Runs only when the
 * environment variable ZOTACRONYM_SCREENSHOT_DIR names a directory to
 * write to.
 */

const THEME_PREF = "browser.theme.toolbar-theme";
const PANE_ID = `${config.addonRef}-prefpane`;
const ROOT_ID = `zotero-prefpane-${config.addonRef}`;

async function waitFor<T>(
  check: () => T | undefined | null | false,
  what: string,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) {
      return value;
    }
    if (Date.now() - start > 15000) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await Zotero.Promise.delay(50);
  }
}

/** Save the window, or the part of it given by `rect`, as a PNG file. */
async function capture(
  win: any,
  file: string,
  rect = { x: 0, y: 0, width: win.innerWidth, height: win.innerHeight },
) {
  const doc = win.document;
  const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.width = Math.round(rect.width);
  canvas.height = Math.round(rect.height);
  canvas
    .getContext("2d")
    .drawWindow(
      win,
      Math.round(rect.x),
      Math.round(rect.y),
      canvas.width,
      canvas.height,
      "rgb(128,128,128)",
    );
  const data: string = canvas.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(data.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  await IOUtils.write(file, bytes);
}

describe("library UI screenshots", function () {
  this.timeout(180000);

  let dir: string;
  const created: number[] = [];

  before(function () {
    dir = Services.env.get("ZOTACRONYM_SCREENSHOT_DIR");
    if (!dir) {
      this.skip();
    }
  });

  after(async function () {
    if (created.length) {
      await Zotero.Items.erase(created);
    }
  });

  async function createItem(names: string[], extra: string, title: string) {
    const item = new Zotero.Item("report");
    item.setField("title", title);
    item.setCreators(
      names.map((name) => ({ name, creatorType: "author" })) as any,
    );
    item.setField("extra", extra);
    await item.saveTx();
    created.push(item.id);
    return item;
  }

  it("saves light and dark screenshots", async function () {
    const WHO = "World Health Organization";
    const WB = "World Bank";
    const UNICEF = "United Nations Children's Fund";
    const single = await createItem(
      [WHO],
      `Author Acronym: ${WHO} = WHO`,
      "World health statistics 2024",
    );
    const multi = await createItem(
      [WHO, WB],
      `Author Acronym: ${WHO} = WHO\nAuthor Acronym: ${WB} = WB`,
      "Joint report on health financing",
    );
    // A person among the authors, and an organization without an acronym.
    multi.setCreators([
      { name: WHO, creatorType: "author" },
      { firstName: "Jane", lastName: "Smith", creatorType: "author" },
      { name: WB, creatorType: "author" },
      { name: UNICEF, creatorType: "author" },
    ] as any);
    await multi.saveTx();
    // WHO has an acronym elsewhere in the library, so it is suggested.
    const suggested = await createItem([WHO], "", "Global tuberculosis report");
    await createItem([WB], `Author Acronym: ${WB} = IBRD`, "Annual report");
    await (Zotero as any)[config.addonInstance].api.data.index.flush();

    const hadPref = Services.prefs.prefHasUserValue(THEME_PREF);
    const oldPref = hadPref ? Services.prefs.getIntPref(THEME_PREF) : 0;
    const main = Zotero.getMainWindow() as any;
    const paneID = (
      Zotero.ItemPaneManager as any
    ).customSectionData.options.find(
      (option: { pluginID: string }) => option.pluginID === config.addonID,
    ).paneID;
    try {
      for (const [theme, value] of [
        ["light", 1],
        ["dark", 0],
      ] as const) {
        Services.prefs.setIntPref(THEME_PREF, value);
        for (const [name, item] of [
          ["single", single],
          ["multi", multi],
          ["suggested", suggested],
        ] as const) {
          await main.ZoteroPane.selectItem(item.id);
          const section = await waitFor(() => {
            const found = main.document.querySelector(
              `#zotero-item-pane item-pane-custom-section[data-pane="${main.CSS.escape(paneID)}"]`,
            );
            return found && !found.hidden && found;
          }, "section");
          main.ZoteroPane.itemPane
            .querySelector("item-details")
            .scrollToPane(paneID, "instant");
          await Zotero.Promise.delay(1500);
          await capture(
            main,
            PathUtils.join(dir, `${theme}-item-pane-${name}.png`),
          );
          const box = section.getBoundingClientRect();
          await capture(
            main,
            PathUtils.join(dir, `${theme}-section-${name}.png`),
            {
              x: box.x - 8,
              y: box.y - 8,
              width: box.width + 16,
              height: box.height + 16,
            },
          );
        }

        const win = Zotero.Utilities.Internal.openPreferences(PANE_ID) as any;
        try {
          const root = await waitFor(
            () => win.document?.getElementById(ROOT_ID),
            "pane",
          );
          const section = await waitFor(
            () => root.zotacronymAcronymList,
            "section",
          );
          await waitFor(() => section.state, "data");
          await section.ready;
          section.selectOrganization(WHO);
          await Zotero.Promise.delay(1500);
          await capture(win, PathUtils.join(dir, `${theme}-settings.png`));
        } finally {
          win.close();
        }
      }
    } finally {
      if (hadPref) {
        Services.prefs.setIntPref(THEME_PREF, oldPref);
      } else {
        Services.prefs.clearUserPref(THEME_PREF);
      }
    }
  });
});
