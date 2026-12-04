import { config } from "../../package.json";
import { IO_AVAILABLE, IO_SETTING } from "../engine/sessionAdapter";

/**
 * The "Use acronyms for organization authors" checkbox in Zotero's Document
 * Preferences dialog (integrationDocPrefs.xhtml). Word, LibreOffice and
 * Google Docs all open this same dialog through
 * Zotero.Integration.displayDialog, as a separate window.
 *
 * The checkbox only talks to the dialog's `io` object. The engine adapter
 * (src/engine/) fills in the two properties below before the dialog opens,
 * and reads IO_VALUE back after the user clicks OK. Nothing in Zotero is
 * wrapped or patched here: a window watcher notices the dialog and adds one
 * row to it.
 */

/**
 * io properties shared with the engine adapter: the document's value
 * ("on" or "off") and whether the adapter is installed. Without the adapter
 * the checkbox would do nothing, so it is not shown.
 */
export const IO_VALUE = IO_SETTING;
export { IO_AVAILABLE };

export const DOC_PREFS_URL =
  "chrome://zotero/content/integration/integrationDocPrefs.xhtml";

const VARIANTS_URL = `chrome://${config.addonRef}/content/styles/variants.json`;

/** The scaffold renames addon/locale/<lang>/docPrefs.ftl to this. */
const FTL_FILE = `${config.addonRef}-docPrefs.ftl`;

/** Fluent message IDs, prefixed with addonRef by the scaffold build. */
const L10N = {
  checkbox: `${config.addonRef}-docprefs-acronyms`,
  description: `${config.addonRef}-docprefs-acronyms-description`,
  unavailable: `${config.addonRef}-docprefs-acronyms-unavailable`,
};

/** IDs of the nodes we add, so any copy of this module can find them. */
export const NODE_IDS = {
  row: `${config.addonRef}-docprefs-row`,
  checkbox: `${config.addonRef}-docprefs-checkbox`,
  description: `${config.addonRef}-docprefs-description`,
  hint: `${config.addonRef}-docprefs-unavailable`,
  ftlLink: `${config.addonRef}-docprefs-ftl`,
};

/** Marks the Advanced options header we made focusable. */
const DATA_HEADER = "data-zotacronym-keyboard";

/** Expando on the row holding its cleanup function. */
const CLEANUP = "_zotAcronymCleanup";

const HTML_NS = "http://www.w3.org/1999/xhtml";

// ---------------------------------------------------------------------------
// Pure logic
// ---------------------------------------------------------------------------

export type DocPrefValue = "on" | "off";

/** Checkbox state for an io value. Anything but "on" means off. */
export function isAcronymOn(value: unknown): boolean {
  return value === "on";
}

/** io value for a checkbox state. */
export function toDocPrefValue(checked: boolean): DocPrefValue {
  return checked ? "on" : "off";
}

/** Whether the dialog should get the checkbox at all. */
export function shouldInject(io: unknown): boolean {
  return !!io && (io as Record<string, unknown>)[IO_AVAILABLE] === true;
}

/** Style IDs listed in the variant manifest (variants.json). */
export function parseVariantStyleIDs(json: string): Set<string> {
  const manifest = JSON.parse(json);
  const variants = manifest?.variants;
  if (!variants || typeof variants !== "object") {
    throw new Error("Variant manifest has no variants");
  }
  return new Set(Object.keys(variants));
}

/** Whether acronyms can be used with this style. */
export function isStyleSupported(
  styleID: unknown,
  supported: ReadonlySet<string>,
): boolean {
  return typeof styleID === "string" && supported.has(styleID);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Non-null while started. A new object each start, so stale work can tell. */
let session: { observer: { observe: (...args: any[]) => void } } | null = null;
let manifestPromise: Promise<Set<string>> | null = null;

/** Start watching for Document Preferences dialogs. */
export function startDocPrefsCheckbox(): void {
  if (session) return;
  const current = {
    observer: {
      observe(subject: any, topic: string) {
        if (topic === "domwindowopened") watchWindow(subject, current);
      },
    },
  };
  session = current;
  try {
    Services.ww.registerNotification(current.observer as any);
    // A dialog may already be open, for example when the plugin is
    // enabled or updated while the user has it on screen.
    for (const win of openWindows()) {
      if (isDocPrefsWindow(win)) void injectWhenReady(win, current);
    }
  } catch (e) {
    logError(e);
  }
}

/** Stop watching, and take the checkbox out of any open dialog. */
export function stopDocPrefsCheckbox(): void {
  if (session) {
    try {
      Services.ww.unregisterNotification(session.observer as any);
    } catch (e) {
      logError(e);
    }
    session = null;
  }
  manifestPromise = null;
  for (const win of openWindows()) {
    if (isDocPrefsWindow(win)) removeDocPrefsCheckbox(win);
  }
}

/**
 * Remove everything we added to one dialog and restore its layout. Works
 * from the DOM alone, so it also cleans up after another copy of this
 * module (an older plugin version, or the test bundle).
 */
export function removeDocPrefsCheckbox(win: Window): void {
  try {
    const doc = win.document;
    doc.getElementById(NODE_IDS.ftlLink)?.remove();
    const row = doc.getElementById(NODE_IDS.row) as any;
    if (!row) return;
    if (typeof row[CLEANUP] === "function") row[CLEANUP]();
    // Works even if the cleanup function was out of reach (another copy of
    // this module): a header that is not focusable never gets the keys its
    // leftover listener handles.
    restoreAdvancedHeader(doc);
    row.remove();
    restoreAdvancedOptionsVisibility(doc);
    resizeDialog(win);
  } catch (e) {
    logError(e);
  }
}

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

function* openWindows(): Generator<Window> {
  const windows = Services.wm.getEnumerator(null as any);
  while (windows.hasMoreElements()) {
    yield windows.getNext() as unknown as Window;
  }
}

function isDocPrefsWindow(win: Window): boolean {
  try {
    return !win.closed && win.location.href === DOC_PREFS_URL;
  } catch {
    return false;
  }
}

/**
 * domwindowopened fires before the window has its document. The first
 * load can be the initial about:blank, so keep listening until the real
 * document has loaded.
 */
function watchWindow(win: Window, owner: typeof session) {
  const onLoad = () => {
    let href: string;
    try {
      href = win.location.href;
    } catch {
      return;
    }
    if (href === "about:blank") return;
    win.removeEventListener("load", onLoad);
    if (href === DOC_PREFS_URL && session === owner) {
      void injectWhenReady(win, owner);
    }
  };
  win.addEventListener("load", onLoad);
}

/**
 * Wait until the dialog's own script has finished setting up (it selects
 * the style and sets up the advanced options), then add the row.
 */
async function injectWhenReady(win: Window, owner: typeof session) {
  try {
    const w = win as any;
    if (win.document.readyState !== "complete") {
      await new Promise((resolve) =>
        win.addEventListener("load", resolve, { once: true }),
      );
    }
    if (!w.isLoadedPromise) {
      throw new Error("Document Preferences dialog has no isLoadedPromise");
    }
    await w.isLoadedPromise;
    if (session !== owner || win.closed) return;

    const io = getDialogIO(win);
    if (!shouldInject(io)) return;
    if (win.document.getElementById(NODE_IDS.row)) return;

    const supported = await loadVariantStyleIDs();
    if (session !== owner || win.closed) return;
    if (win.document.getElementById(NODE_IDS.row)) return;

    await injectCheckbox(win, io, supported);
  } catch (e) {
    logError(e);
    // Never leave a half-built row behind.
    if (!win.closed) removeDocPrefsCheckbox(win);
  }
}

/** The io object the dialog was opened with, as bibliography.js reads it. */
function getDialogIO(win: Window): any {
  const args = (win as any).arguments;
  if (!args || !args.length || !args[0]) return null;
  const io = args[0];
  return io.wrappedJSObject || io;
}

function loadVariantStyleIDs(): Promise<Set<string>> {
  if (!manifestPromise) {
    manifestPromise = (async () => {
      const json = await Zotero.File.getContentsFromURLAsync(VARIANTS_URL);
      return parseVariantStyleIDs(json);
    })();
    // Let a later dialog try again if loading failed.
    manifestPromise.catch(() => {
      manifestPromise = null;
    });
  }
  return manifestPromise;
}

// ---------------------------------------------------------------------------
// Injection
// ---------------------------------------------------------------------------

async function injectCheckbox(
  win: Window,
  io: any,
  supported: ReadonlySet<string>,
) {
  const doc = win.document;
  const w = win as any;
  const configurator = doc.getElementById("style-configurator") as any;
  if (!configurator) throw new Error("Style configurator not found");

  insertFTL(doc);

  const row = createRow(doc, isAcronymOn(io[IO_VALUE]));
  const checkbox = row.querySelector(`#${NODE_IDS.checkbox}`) as any;
  const hint = row.querySelector(`#${NODE_IDS.hint}`) as any;

  if (!placeRow(doc, row)) {
    throw new Error("No place for the acronym checkbox in the dialog");
  }

  const updateForStyle = () => {
    if (!row.isConnected) return;
    const available = isStyleSupported(configurator.style, supported);
    const changed = checkbox.disabled === available;
    // A disabled checkbox keeps its value, so switching back to a
    // supported style restores what the user chose.
    setAvailable(checkbox, hint, available);
    if (changed) resizeDialog(win);
  };
  const onCommand = () => {
    // Lets Zotero warn about unsaved changes, as for its own checkboxes.
    w.isPristine = false;
  };
  // Write on OK only. Cancel and window close never reach this, so they
  // leave io as it was.
  const onAccept = () => {
    if (!row.isConnected) return;
    io[IO_VALUE] = toDocPrefValue(!!checkbox.checked);
  };

  checkbox.addEventListener("command", onCommand);
  configurator.addEventListener("select", updateForStyle);
  win.addEventListener("dialogaccept", onAccept);
  const restoreHeader = makeAdvancedHeaderKeyboardAccessible(doc);
  row[CLEANUP] = () => {
    checkbox.removeEventListener("command", onCommand);
    configurator.removeEventListener("select", updateForStyle);
    win.removeEventListener("dialogaccept", onAccept);
    restoreHeader();
    delete row[CLEANUP];
  };

  setAvailable(checkbox, hint, isStyleSupported(configurator.style, supported));

  // Size the window once the new strings are in, the way the dialog
  // sizes itself after its own changes.
  try {
    await doc.l10n?.translateFragment(row);
  } catch (e) {
    logError(e);
  }
  resizeDialog(win);
}

/** Link our Fluent file into the dialog, like MozXULElement.insertFTLIfNeeded. */
function insertFTL(doc: Document) {
  if (doc.getElementById(NODE_IDS.ftlLink)) return;
  const container =
    doc.querySelector("linkset") || doc.head || doc.documentElement;
  const link = doc.createElementNS(HTML_NS, "link");
  link.id = NODE_IDS.ftlLink;
  link.setAttribute("rel", "localization");
  link.setAttribute("href", FTL_FILE);
  container!.appendChild(link);
}

/** Same markup as the dialog's own advanced option rows. */
function createRow(doc: Document, checked: boolean): any {
  const row = doc.createXULElement("vbox");
  row.id = NODE_IDS.row;
  row.className = "advanced-row";

  const checkbox = doc.createXULElement("checkbox");
  checkbox.id = NODE_IDS.checkbox;
  checkbox.className = "advanced-checkbox";
  checkbox.setAttribute("native", "true");
  checkbox.setAttribute("data-l10n-id", L10N.checkbox);
  checkbox.setAttribute("aria-describedby", NODE_IDS.description);
  if (checked) checkbox.setAttribute("checked", "true");

  const description = doc.createXULElement("description");
  description.id = NODE_IDS.description;
  description.className = "row-description";
  description.setAttribute("data-l10n-id", L10N.description);

  const hint = doc.createXULElement("label");
  hint.id = NODE_IDS.hint;
  hint.className = "row-description";
  hint.setAttribute("data-l10n-id", L10N.unavailable);
  hint.setAttribute("hidden", "true");

  row.append(checkbox, description, hint);
  return row;
}

/**
 * Enable or disable the checkbox for the current style. The "not
 * available" hint is part of the checkbox's accessible description only
 * while it is shown: a hidden element named in aria-describedby is still
 * read out.
 */
function setAvailable(checkbox: any, hint: any, available: boolean) {
  checkbox.disabled = !available;
  hint.hidden = available;
  checkbox.setAttribute(
    "aria-describedby",
    available
      ? NODE_IDS.description
      : `${NODE_IDS.description} ${NODE_IDS.hint}`,
  );
}

/**
 * The "Advanced options" header that shows and hides the section our row
 * is in. Zotero starts it collapsed and only listens for clicks, so
 * without this a keyboard user could never reach the checkbox. While our
 * row is in the dialog, the header becomes a focusable button that Enter
 * and Space toggle (through Zotero's own click handler), with its state in
 * aria-expanded. Nothing is changed if Zotero already made the header
 * focusable. Returns a function that undoes the change.
 */
export function makeAdvancedHeaderKeyboardAccessible(
  doc: Document,
): () => void {
  const header = doc.querySelector(".advanced-options > .advanced-header");
  if (!header || header.hasAttribute("tabindex")) return () => {};
  const update = () =>
    header.setAttribute(
      "aria-expanded",
      String(!header.classList.contains("collapsed")),
    );
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    (header as any).click();
  };
  const observer = new (doc.defaultView as any).MutationObserver(update);
  header.setAttribute("tabindex", "0");
  header.setAttribute("role", "button");
  header.setAttribute(DATA_HEADER, "true");
  update();
  header.addEventListener("keydown", onKeyDown as EventListener);
  observer.observe(header, { attributes: true, attributeFilter: ["class"] });
  return () => {
    observer.disconnect();
    header.removeEventListener("keydown", onKeyDown as EventListener);
    restoreAdvancedHeader(doc);
  };
}

/** Undo makeAdvancedHeaderKeyboardAccessible, from the DOM alone. */
function restoreAdvancedHeader(doc: Document) {
  const header = doc.querySelector(`[${DATA_HEADER}]`);
  if (!header) return;
  for (const name of ["tabindex", "role", "aria-expanded", DATA_HEADER]) {
    header.removeAttribute(name);
  }
}

/**
 * Where the row goes. Kept in one place so it can move: today it sits
 * last under "Advanced options", next to the journal abbreviations row.
 * To make it always visible instead, insert it after
 * #automaticCitationUpdates-vbox.
 */
function placeRow(doc: Document, row: Element): boolean {
  const body = doc.querySelector(".advanced-options > .advanced-body");
  if (!body) return false;
  body.append(row);
  // The dialog hides the whole section when every row in it is hidden
  // (for example a note style in Google Docs). Ours is always shown.
  const section = body.closest(".advanced-options") as any;
  if (section) section.hidden = false;
  return true;
}

/** Undo placeRow's change to the section, using the dialog's own rule. */
function restoreAdvancedOptionsVisibility(doc: Document) {
  const section = doc.querySelector(".advanced-options") as any;
  const body = section?.querySelector(".advanced-body");
  if (!section || !body) return;
  section.hidden = !Array.from(body.childNodes).some(
    (elem: any) => !elem.hidden,
  );
}

function resizeDialog(win: Window) {
  try {
    (win as any).Zotero_File_Interface_Bibliography?.updateWindowSize?.();
  } catch (e) {
    logError(e);
  }
}

function logError(e: unknown) {
  Zotero.debug(`ZotAcronym: Document Preferences checkbox: ${e}`);
  Zotero.logError(e as Error);
}
