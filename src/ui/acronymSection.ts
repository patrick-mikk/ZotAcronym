/**
 * The "Author Acronyms" section of the item pane, registered through
 * Zotero's official item pane API.
 *
 * The section lists the item's organization creators (single-field
 * names), one line each, in creator order. Each line shows the
 * organization's name and a field for its acronym, so it is always clear
 * which author an acronym belongs to. People are not listed, since only
 * organizations get acronyms.
 *
 * A field is saved when it loses focus or Enter is pressed, like Zotero's
 * own fields. Escape restores the stored value. Clearing a field removes
 * that organization's line from Extra. Lines for organizations that are no
 * longer creators are left alone.
 *
 * The section never writes anything on its own: an acronym the library
 * index knows for the organization is not filled in.
 */

import { config } from "../../package.json";
import type { DataApi } from "../data";
import { getLocaleID, getString } from "../utils/locale";

/** Pane ID before Zotero prefixes it with the plugin ID. */
const PANE_ID = "author-acronyms";

/** Fluent file with the section's strings, added to every main window. */
const FTL_FILE = `${config.addonRef}-addon.ftl`;

const CONTENT = `chrome://${config.addonRef}/content`;

const HTML_NS = "http://www.w3.org/1999/xhtml";

/** The ID Zotero returned, needed to unregister the section. */
let paneID: string | false = false;

/** Notifier observer that updates sections when their item is edited. */
let observerID: string | null = null;

/** What saving one field did. */
export interface FieldSaveResult {
  /** Whether the item was saved. */
  saved: boolean;
  /** Why nothing was saved, if the value could not be used. */
  error?: Error;
}

/**
 * One section element. Zotero creates one per item pane (the library tab
 * and each reader tab's context pane) and calls the hooks with its body.
 */
interface SectionView {
  body: HTMLElement;
  item?: Zotero.Item;
  tabType: string;
  /** Whether the pane is in edit mode. */
  editable: boolean;
  /** ID of the item the rows were built for. */
  renderedItemID?: number;
  /** The last save started from this section, for tests. */
  saving: Promise<FieldSaveResult>;
  setEnabled(enabled: boolean): void;
  refresh(): Promise<void>;
}

/** Sections that exist now, by body element. */
const views = new Map<HTMLElement, SectionView>();

/** What tests reach through the section body as `zotacronymSection`. */
export interface SectionTestHooks {
  readonly item: Zotero.Item | undefined;
  /** The last save started from this section. */
  readonly saving: Promise<FieldSaveResult>;
  /** Save a value for one organization, as leaving its field would. */
  save(organization: string, value: string): Promise<FieldSaveResult>;
}

/** Add the section to the item pane. Safe to call twice. */
export function registerAcronymSection(): void {
  if (paneID) {
    return;
  }
  paneID = Zotero.ItemPaneManager.registerSection({
    paneID: PANE_ID,
    pluginID: config.addonID,
    header: {
      l10nID: getLocaleID("item-pane-section-header"),
      icon: `${CONTENT}/icons/section-16.svg`,
      darkIcon: `${CONTENT}/icons/section-16-dark.svg`,
    },
    sidenav: {
      l10nID: getLocaleID("item-pane-section-sidenav"),
      icon: `${CONTENT}/icons/section-20.svg`,
      darkIcon: `${CONTENT}/icons/section-20-dark.svg`,
    },
    bodyXHTML: `<html:link rel="stylesheet" href="${CONTENT}/itemPane.css"/><html:div class="${config.addonRef}-acronyms"/>`,
    onInit: (props) => {
      const view: SectionView = {
        body: props.body,
        item: props.item,
        tabType: props.tabType,
        editable: props.editable,
        saving: Promise.resolve({ saved: false }),
        setEnabled: props.setEnabled,
        refresh: props.refresh,
      };
      views.set(props.body, view);
      (props.body as any).zotacronymSection = testHooks(view);
    },
    onDestroy: ({ body }) => {
      views.delete(body);
      delete (body as any).zotacronymSection;
    },
    onItemChange: ({ body, item, tabType, editable, setEnabled }) => {
      const view = views.get(body);
      if (view) {
        // Save a field that is still being edited to the item it belongs
        // to, before the section switches to the new item.
        if (view.item && view.item.id !== item?.id) {
          focusedField(body)?.blur();
        }
        view.item = item;
        view.tabType = tabType;
        view.editable = editable;
      }
      setEnabled(shouldShow(item, tabType));
    },
    onRender: ({ body, item, editable, setSectionSummary }) => {
      const view = views.get(body);
      if (!view || !item) {
        return;
      }
      view.item = item;
      view.editable = editable;
      renderRows(view);
      setSectionSummary(summary(item));
    },
  });
  if (!paneID) {
    Zotero.logError(new Error("Could not register the author acronym section"));
    return;
  }
  // Zotero renders a section again only when it switches to another item.
  // Its own sections watch the notifier for edits of the shown item, and
  // the section API passes `refresh` to plugins for the same purpose.
  observerID = Zotero.Notifier.registerObserver(
    {
      notify: (event: string, _type: string, ids: (number | string)[]) => {
        if (event === "modify") {
          updateViews(ids.map(Number));
        }
      },
    },
    ["item"],
    `${config.addonRef}-acronym-section`,
  );
}

/** Remove the section again. */
export function unregisterAcronymSection(): void {
  if (observerID) {
    Zotero.Notifier.unregisterObserver(observerID);
    observerID = null;
  }
  if (paneID) {
    Zotero.ItemPaneManager.unregisterSection(paneID);
    paneID = false;
  }
  views.clear();
}

/** Make the section's strings available in a main window. */
export function addAcronymSectionStrings(win: Window): void {
  (win as any).MozXULElement?.insertFTLIfNeeded(FTL_FILE);
}

/** Remove the section's strings from every open main window. */
export function removeAcronymSectionStrings(): void {
  for (const win of Zotero.getMainWindows()) {
    win.document
      .querySelector(`link[rel="localization"][href="${FTL_FILE}"]`)
      ?.remove();
  }
}

/**
 * Whether the section is shown: for a regular item with at least one
 * organization creator. In the library it is also hidden while several
 * items are selected. Zotero 10 hides plugin sections during batch
 * editing, and this keeps an edit of the first item from showing it again.
 */
function shouldShow(item: Zotero.Item | undefined, tabType: string): boolean {
  return Boolean(
    item &&
    item.isRegularItem() &&
    dataApi().getOrganizationCreators(item).length > 0 &&
    !(tabType === "library" && isInBatchSelection(item)),
  );
}

/** Show, hide and update the sections whose item was edited. */
function updateViews(itemIDs: number[]): void {
  for (const view of views.values()) {
    const item = view.item;
    if (!item || !itemIDs.includes(item.id)) {
      continue;
    }
    try {
      const show = shouldShow(item, view.tabType);
      view.setEnabled(show);
      if (show) {
        view.refresh().catch((e) => Zotero.logError(e));
      }
    } catch (e) {
      Zotero.logError(e as Error);
    }
  }
}

/** The acronyms of the item's organizations, for the collapsed header. */
function summary(item: Zotero.Item): string {
  const data = dataApi();
  const acronyms = data.getItemAcronyms(item);
  return data
    .getOrganizationCreators(item)
    .map((name) => acronyms.get(name))
    .filter((acronym): acronym is string => Boolean(acronym))
    .join(", ");
}

/**
 * Build one row per organization, or update the rows already there when
 * the shown item was only edited. A field that is being edited keeps what
 * the user typed.
 */
function renderRows(view: SectionView): void {
  const item = view.item!;
  const container = view.body.querySelector(
    `.${config.addonRef}-acronyms`,
  ) as HTMLElement | null;
  if (!container) {
    return;
  }
  const data = dataApi();
  const organizations = data.getOrganizationCreators(item);
  const acronyms = data.getItemAcronyms(item);
  const readOnly = !(view.editable && item.isEditable());

  const rows = [...container.children] as HTMLElement[];
  const sameRows =
    view.renderedItemID === item.id &&
    rows.length === organizations.length &&
    rows.every((row, i) => organizationOf(row) === organizations[i]);
  if (!sameRows) {
    container.replaceChildren(
      ...organizations.map((name) => createRow(view, name)),
    );
    view.renderedItemID = item.id;
  }
  for (const row of container.children as HTMLCollectionOf<HTMLElement>) {
    const field = fieldOf(row);
    field.readOnly = readOnly;
    field.placeholder = readOnly
      ? ""
      : getString("item-pane-acronym-placeholder");
    if (!field.focused) {
      field.value = acronyms.get(organizationOf(row)) ?? "";
    }
  }
}

function createRow(view: SectionView, organization: string): HTMLElement {
  const doc = view.body.ownerDocument!;
  const row = doc.createElementNS(HTML_NS, "div") as HTMLElement;
  row.className = `${config.addonRef}-acronym-row`;
  row.dataset.organization = organization;

  const label = doc.createElementNS(HTML_NS, "label") as HTMLElement;
  label.className = `${config.addonRef}-organization`;
  label.textContent = organization;

  const field = doc.createXULElement("editable-text") as EditableText;
  field.setAttribute("nowrap", "true");
  field.setAttribute("tight", "true");
  field.setAttribute(
    "aria-label",
    getString("item-pane-acronym-field", { args: { organization } }),
  );
  field.addEventListener("blur", () => {
    void saveField(view, organization, field);
  });
  // The field is inside a custom element, so the label cannot point to it
  // with `for`. Clicking the name focuses the field instead.
  label.addEventListener("click", () => field.focus());

  row.append(label, field);
  return row;
}

/** Save what a field holds, when the user leaves it. */
function saveField(
  view: SectionView,
  organization: string,
  field: EditableText,
): Promise<FieldSaveResult> {
  const item = view.item;
  if (!item || field.readOnly) {
    return view.saving;
  }
  const value = field.value;
  view.saving = view.saving.then(async () => {
    const result = await saveAcronym(item, organization, value);
    if (view.item === item && !field.focused) {
      // Show the stored value: trimmed, or the old one after an error.
      field.value = dataApi().getItemAcronym(item, organization) ?? "";
    }
    return result;
  });
  return view.saving;
}

/**
 * Set, change or remove one organization's acronym on an item, and tell
 * the user if that failed.
 */
async function saveAcronym(
  item: Zotero.Item,
  organization: string,
  value: string,
): Promise<FieldSaveResult> {
  const data = dataApi();
  const acronym = value.trim();
  if ((data.getItemAcronym(item, organization) ?? "") === acronym) {
    return { saved: false };
  }
  try {
    if (/[=\r\n]/.test(acronym)) {
      throw new InvalidAcronymError(
        `Acronym for ${organization} must not contain '=' or a line break`,
      );
    }
    return {
      saved: await data.setItemAcronym(item, organization, acronym || null),
    };
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    showSaveError(error);
    return { saved: false, error };
  }
}

class InvalidAcronymError extends Error {
  name = "InvalidAcronymError";
}

function showSaveError(error: Error): void {
  let message: string;
  if (error instanceof InvalidAcronymError) {
    message = getString("item-pane-acronym-error-invalid");
  } else {
    Zotero.logError(error);
    message = getString("item-pane-acronym-error-other", {
      args: { message: error.message },
    });
  }
  const progress = new Zotero.ProgressWindow({ closeOnClick: true });
  progress.changeHeadline(getString("item-pane-acronym-error-title"));
  progress.addDescription(message);
  progress.show();
  progress.startCloseTimer(8000);
}

function testHooks(view: SectionView): SectionTestHooks {
  return {
    get item() {
      return view.item;
    },
    get saving() {
      return view.saving;
    },
    save(organization: string, value: string) {
      const row = [
        ...(view.body.querySelectorAll(
          "[data-organization]",
        ) as NodeListOf<HTMLElement>),
      ].find((candidate) => organizationOf(candidate) === organization);
      if (!row) {
        return Promise.reject(new Error(`No row for ${organization}`));
      }
      const field = fieldOf(row);
      field.value = value;
      return saveField(view, organization, field);
    },
  };
}

/** The parts of Zotero's editable-text element used here. */
interface EditableText extends XULElement {
  value: string;
  placeholder: string;
  readOnly: boolean;
  readonly focused: boolean;
  focus(): void;
  blur(): void;
}

function organizationOf(row: HTMLElement): string {
  return row.dataset.organization ?? "";
}

function fieldOf(row: HTMLElement): EditableText {
  return row.querySelector("editable-text") as unknown as EditableText;
}

function focusedField(body: HTMLElement): EditableText | undefined {
  return [
    ...(body.querySelectorAll(
      "editable-text",
    ) as unknown as Iterable<EditableText>),
  ].find((field) => field.focused);
}

/** Whether the item is one of several items selected in the library. */
function isInBatchSelection(item: Zotero.Item): boolean {
  try {
    const selected = Zotero.getActiveZoteroPane()?.getSelectedItems() ?? [];
    return (
      selected.length > 1 && selected.some((other) => other.id === item.id)
    );
  } catch {
    return false;
  }
}

function dataApi(): DataApi {
  const data = addon.api.data;
  if (!data) {
    throw new Error("ZotAcronym data layer is not running");
  }
  return data;
}
