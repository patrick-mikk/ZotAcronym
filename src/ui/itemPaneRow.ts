/**
 * The "Author acronym" row in the item pane's Info section, directly under
 * the creators. Registered through Zotero's official item pane API.
 *
 * The row is shown for regular items with at least one organization
 * creator (a single-field name). Its text form is described in
 * `acronymRowText.ts`. Edits are saved through the data layer's
 * `setItemAcronym`, one organization at a time, and only for the
 * organizations whose acronym really changed.
 *
 * The row never writes anything on its own: an acronym the library index
 * knows for the organization is not filled in. The item pane API has no
 * hook for a placeholder, so no hint is shown either.
 */

import { config } from "../../package.json";
import type { DataApi } from "../data";
import { setAcronym } from "../data/extraField";
import { getLocaleID, getString } from "../utils/locale";
import {
  AcronymRowError,
  formatAcronymRow,
  parseAcronymRow,
} from "./acronymRowText";

/** Row ID before Zotero prefixes it with the plugin ID. */
const ROW_ID = "author-acronym";

/** Fluent file with the row's strings, added to every main window. */
const FTL_FILE = `${config.addonRef}-addon.ftl`;

/** The ID Zotero returned, needed to refresh and unregister the row. */
let rowID: string | false = false;

/** Notifier observer that updates the row when an item's creators change. */
let observerID: string | null = null;

/** What saving a row value did. */
export interface RowSaveResult {
  /** Whether the item was saved. */
  saved: boolean;
  /** Why nothing was saved, if the value could not be used. */
  error?: Error;
}

/** Add the row to the item pane. Safe to call twice. */
export function registerItemPaneRow(): void {
  if (rowID) {
    return;
  }
  rowID = Zotero.ItemPaneManager.registerInfoRow({
    rowID: ROW_ID,
    pluginID: config.addonID,
    label: { l10nID: getLocaleID("item-pane-acronym-label") },
    position: "afterCreators",
    multiline: false,
    nowrap: false,
    editable: true,
    onGetData: ({ item }) => getRowText(dataApi(), item),
    // Zotero ignores the return value. Tests await it.
    onSetData: (({ item, value }) => onRowEdited(item, value)) as (
      options: _ZoteroTypes.ItemPaneManagerInfoRow.SetDataHookArgs,
    ) => void,
    onItemChange: ({ item, tabType, editable, setEnabled, setEditable }) => {
      setEnabled(shouldShow(item, tabType));
      setEditable(editable && item.isEditable());
    },
  });
  if (!rowID) {
    Zotero.logError(new Error("Could not register the author acronym row"));
    return;
  }
  observerID = Zotero.Notifier.registerObserver(
    {
      notify: (event: string, _type: string, ids: (number | string)[]) => {
        if (event === "modify") {
          updateShownRows(ids.map(Number));
        }
      },
    },
    ["item"],
    `${config.addonRef}-item-pane-row`,
  );
}

function shouldShow(item: Zotero.Item, tabType: string): boolean {
  return (
    isRowShown(dataApi(), item) &&
    !(tabType === "library" && isInBatchSelection(item))
  );
}

/**
 * Zotero calls onItemChange only when the pane switches to another item,
 * not when the shown item is edited. So when an organization author is
 * added to or removed from a shown item, show or hide the row here. The
 * item pane API has no call for this, so it uses the row element the API
 * created, and does nothing if Zotero's markup is not as expected.
 */
function updateShownRows(itemIDs: number[]): void {
  if (!rowID) {
    return;
  }
  for (const win of Zotero.getMainWindows()) {
    try {
      for (const box of win.document.querySelectorAll("info-box")) {
        const item = (box as any).item as Zotero.Item | undefined;
        if (!item || !itemIDs.includes(item.id)) {
          continue;
        }
        const row = box.querySelector(
          `.meta-row[data-custom-row-id="${win.CSS.escape(rowID)}"]`,
        ) as HTMLElement | null;
        if (row) {
          row.hidden = !shouldShow(item, (box as any).tabType ?? "library");
        }
      }
    } catch (e) {
      Zotero.logError(e as Error);
    }
  }
}

/** Remove the row again. */
export function unregisterItemPaneRow(): void {
  if (observerID) {
    Zotero.Notifier.unregisterObserver(observerID);
    observerID = null;
  }
  if (rowID) {
    Zotero.ItemPaneManager.unregisterInfoRow(rowID);
    rowID = false;
  }
}

/** Make the row's strings available in a main window. */
export function addItemPaneRowStrings(win: Window): void {
  (win as any).MozXULElement?.insertFTLIfNeeded(FTL_FILE);
}

/** Remove the row's strings from every open main window. */
export function removeItemPaneRowStrings(): void {
  for (const win of Zotero.getMainWindows()) {
    win.document
      .querySelector(`link[rel="localization"][href="${FTL_FILE}"]`)
      ?.remove();
  }
}

/**
 * Whether the row is shown for an item: a regular item with at least one
 * organization creator. The row is also hidden while several items are
 * selected in the library, since it would show and edit only the first.
 */
export function isRowShown(data: DataApi, item: Zotero.Item): boolean {
  return item.isRegularItem() && data.getOrganizationCreators(item).length > 0;
}

/** The row's text for an item. */
export function getRowText(data: DataApi, item: Zotero.Item): string {
  const organizations = data.getOrganizationCreators(item);
  if (!organizations.length) {
    return "";
  }
  return formatAcronymRow(organizations, data.getItemAcronyms(item));
}

/**
 * Save edited row text: set, change or remove the acronym line of every
 * organization whose acronym changed. Every value is checked before
 * anything is saved, so a bad value changes nothing.
 *
 * @returns whether the item was saved
 * @throws AcronymRowError for text that cannot be read, and the data
 *   layer's errors (read-only library, invalid acronym)
 */
export async function saveRowText(
  data: DataApi,
  item: Zotero.Item,
  text: string,
): Promise<boolean> {
  const organizations = data.getOrganizationCreators(item);
  if (!organizations.length) {
    return false;
  }
  const wanted = parseAcronymRow(text, organizations);
  const current = data.getItemAcronyms(item);
  const changes = [...wanted].filter(
    ([organization, acronym]) =>
      (current.get(organization) ?? null) !== acronym,
  );
  // Throws for values the Extra line cannot hold, before any save.
  for (const [organization, acronym] of changes) {
    setAcronym("", organization, acronym);
  }
  let saved = false;
  for (const [organization, acronym] of changes) {
    if (await data.setItemAcronym(item, organization, acronym)) {
      saved = true;
    }
  }
  return saved;
}

/**
 * The row's onSetData hook: save, tell the user if that failed, and show
 * the stored value again (also when the typed text was only reformatted).
 */
async function onRowEdited(
  item: Zotero.Item,
  value: string,
): Promise<RowSaveResult> {
  let result: RowSaveResult;
  try {
    result = { saved: await saveRowText(dataApi(), item, value) };
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    result = { saved: false, error };
    showSaveError(error);
  }
  if (rowID) {
    Zotero.ItemPaneManager.refreshInfoRow(rowID);
  }
  return result;
}

function showSaveError(error: Error): void {
  const message =
    error instanceof AcronymRowError
      ? getString(error.l10nID, { args: error.l10nArgs })
      : getString("item-pane-acronym-error-other", {
          args: { message: error.message },
        });
  if (!(error instanceof AcronymRowError)) {
    Zotero.logError(error);
  }
  const progress = new Zotero.ProgressWindow({ closeOnClick: true });
  progress.changeHeadline(getString("item-pane-acronym-error-title"));
  progress.addDescription(message);
  progress.show();
  progress.startCloseTimer(8000);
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
