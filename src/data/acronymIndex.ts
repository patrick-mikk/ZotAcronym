/**
 * In-memory index of the acronyms used in each library: organization to
 * acronym to the items whose Extra field has that line.
 *
 * Built with one SQL read after startup and kept current through Zotero's
 * notifier. Items in the trash, deleted items and feed items are left out.
 * Every acronym line counts, including lines for organizations that are no
 * longer creators of the item, since the citation engine reads them too.
 */

import { applyItemAcronym, getItemAcronym } from "./acronymStore";
import { parseAcronyms } from "./extraField";

/** One acronym used for an organization, and the items that use it. */
export interface AcronymUsage {
  acronym: string;
  /** Item IDs in ascending order. */
  itemIDs: number[];
}

/** An organization and its acronyms, most used first. */
export interface OrganizationAcronyms {
  organization: string;
  acronyms: AcronymUsage[];
}

interface ItemEntry {
  libraryID: number;
  acronyms: Map<string, string>;
}

/** organization -> acronym -> item IDs */
type LibraryIndex = Map<string, Map<string, Set<number>>>;

const OBSERVER_ID = "zotacronym-acronym-index";

/** Single-field creator mode, as in acronymStore. */
const SINGLE_FIELD = 1;

export class AcronymIndex {
  /** Resolves when the initial build has finished. Never rejects. */
  readonly ready: Promise<void>;

  private resolveReady!: () => void;
  private items = new Map<number, ItemEntry>();
  private libraries = new Map<number, LibraryIndex>();
  private observerID: string | null = null;
  private destroyed = false;
  /** Notifier updates run one after another on this chain. */
  private updates: Promise<void> = Promise.resolve();
  /** Items updated by the notifier while the build was running. */
  private touchedDuringBuild: Set<number> | null = null;

  constructor() {
    this.ready = new Promise((resolve) => {
      this.resolveReady = resolve;
    });
  }

  /**
   * Start listening for changes and build the index in the background.
   * Returns at once; await `ready` for the build.
   */
  start(): void {
    if (this.observerID || this.destroyed) {
      return;
    }
    try {
      this.observerID = Zotero.Notifier.registerObserver(
        {
          notify: (event, type, ids) => this.enqueue(event, type, ids),
        },
        ["item", "group"],
        OBSERVER_ID,
      );
    } catch (e) {
      logError(e);
    }
    void this.build();
  }

  /** Stop listening and drop all data. */
  destroy(): void {
    this.destroyed = true;
    if (this.observerID) {
      Zotero.Notifier.unregisterObserver(this.observerID);
      this.observerID = null;
    }
    this.items.clear();
    this.libraries.clear();
    this.resolveReady();
  }

  /** Wait for the build and any notifier updates still being applied. */
  async flush(): Promise<void> {
    await this.ready;
    let pending: Promise<void>;
    do {
      pending = this.updates;
      await pending;
    } while (pending !== this.updates);
  }

  /**
   * The acronym for an organization in a library: the one on the most
   * items, ties broken by the alphabetically first acronym.
   */
  getAcronym(libraryID: number, organization: string): string | undefined {
    return this.getAcronymUsage(libraryID, organization)[0]?.acronym;
  }

  /** Every acronym used for an organization in a library, most used first. */
  getAcronymUsage(libraryID: number, organization: string): AcronymUsage[] {
    const byAcronym = this.libraries.get(libraryID)?.get(organization.trim());
    return byAcronym ? sortUsage(byAcronym) : [];
  }

  /** All organizations with an acronym in a library, sorted by name. */
  listOrganizations(libraryID: number): OrganizationAcronyms[] {
    const library = this.libraries.get(libraryID);
    if (!library) {
      return [];
    }
    return [...library.entries()]
      .map(([organization, byAcronym]) => ({
        organization,
        acronyms: sortUsage(byAcronym),
      }))
      .sort((a, b) => compareStrings(a.organization, b.organization));
  }

  /** Organizations with more than one acronym in a library. */
  getConflicts(libraryID: number): OrganizationAcronyms[] {
    return this.listOrganizations(libraryID).filter(
      (entry) => entry.acronyms.length > 1,
    );
  }

  /**
   * Regular items in a library, outside the trash, that have the
   * organization as a creator but no acronym line for it.
   *
   * Reads creators from the database, since the index only holds items
   * that already have acronym lines.
   */
  async findItemsMissingAcronym(
    libraryID: number,
    organization: string,
  ): Promise<Zotero.Item[]> {
    const name = organization.trim();
    const items = await this.findItemsWithOrganization(libraryID, name);
    return items.filter((item) => getItemAcronym(item, name) === undefined);
  }

  /**
   * Regular items in a library, outside the trash, that have the
   * organization as a single-field creator of any type.
   */
  async findItemsWithOrganization(
    libraryID: number,
    organization: string,
  ): Promise<Zotero.Item[]> {
    const name = organization.trim();
    if (!name) {
      return [];
    }
    const ids = await Zotero.DB.columnQueryAsync<number>(
      `SELECT DISTINCT IC.itemID FROM itemCreators IC
        JOIN creators C ON C.creatorID = IC.creatorID
        JOIN items I ON I.itemID = IC.itemID
        WHERE I.libraryID = ? AND C.fieldMode = ? AND C.lastName = ?
          AND IC.itemID NOT IN (SELECT itemID FROM deletedItems)
        ORDER BY IC.itemID`,
      [libraryID, SINGLE_FIELD, name],
    );
    if (!ids.length) {
      return [];
    }
    const items = (await Zotero.Items.getAsync(ids)) as Zotero.Item[];
    return items.filter(
      (item) => item && item.isRegularItem() && !item.deleted,
    );
  }

  /**
   * Add the acronym line to every item found by `findItemsMissingAcronym`,
   * in one transaction.
   *
   * @returns the number of items changed
   * @throws if the acronym is empty or the library is read-only
   */
  async applyToAll(
    libraryID: number,
    organization: string,
    acronym: string,
  ): Promise<number> {
    if (!acronym.trim()) {
      throw new Error("Acronym is empty");
    }
    const library = Zotero.Libraries.get(libraryID);
    if (!library) {
      throw new Error(`Library ${libraryID} does not exist`);
    }
    if (!library.editable) {
      throw new Error(`Library ${library.name} is read-only`);
    }
    const items = await this.findItemsMissingAcronym(libraryID, organization);
    if (!items.length) {
      return 0;
    }
    let changed = 0;
    await Zotero.DB.executeTransaction(async () => {
      for (const item of items) {
        if (applyItemAcronym(item, organization, acronym)) {
          await item.save();
          changed++;
        }
      }
    });
    return changed;
  }

  /**
   * Give an organization one acronym across a library: set it on every
   * item found by `findItemsWithOrganization`, replacing a different
   * acronym line for the organization, or remove the line from all of them
   * when the acronym is null or empty. Lines for other organizations are
   * left alone. Runs in one transaction.
   *
   * @returns the number of items changed
   * @throws if the library is read-only or the acronym is not valid
   */
  async setForOrganization(
    libraryID: number,
    organization: string,
    acronym: string | null,
  ): Promise<number> {
    const name = organization.trim();
    const value = (acronym ?? "").trim() || null;
    if (!name) {
      throw new Error("Organization name is empty");
    }
    if (value && /[=\r\n]/.test(value)) {
      throw new Error("Acronym must not contain '=' or a line break");
    }
    const library = Zotero.Libraries.get(libraryID);
    if (!library) {
      throw new Error(`Library ${libraryID} does not exist`);
    }
    if (!library.editable) {
      throw new Error(`Library ${library.name} is read-only`);
    }
    const items = await this.findItemsWithOrganization(libraryID, name);
    if (!items.length) {
      return 0;
    }
    let changed = 0;
    await Zotero.DB.executeTransaction(async () => {
      for (const item of items) {
        if (applyItemAcronym(item, name, value)) {
          await item.save();
          changed++;
        }
      }
    });
    return changed;
  }

  private async build(): Promise<void> {
    this.touchedDuringBuild = new Set();
    try {
      const rows =
        (await Zotero.DB.queryAsync(
          // LIKE is case-insensitive for ASCII, which matches the label rule.
          // The parser makes the exact decision. Zotero requires LIKE
          // patterns to be bound.
          `SELECT I.itemID AS itemID, I.libraryID AS libraryID,
              V.value AS extra
            FROM items I
            JOIN itemData D ON D.itemID = I.itemID
            JOIN itemDataValues V ON V.valueID = D.valueID
            JOIN libraries L ON L.libraryID = I.libraryID
            WHERE D.fieldID = ? AND V.value LIKE ?
              AND L.type != 'feed'
              AND I.itemID NOT IN (SELECT itemID FROM deletedItems)`,
          [Zotero.ItemFields.getID("extra"), "%acronym%"],
        )) || [];
      if (this.destroyed) {
        return;
      }
      for (const row of rows) {
        const itemID = Number(row.itemID);
        // The notifier already applied a newer state for this item.
        if (this.touchedDuringBuild.has(itemID)) {
          continue;
        }
        this.setEntry(itemID, Number(row.libraryID), parseAcronyms(row.extra));
      }
    } catch (e) {
      logError(e);
    } finally {
      this.touchedDuringBuild = null;
      this.resolveReady();
    }
  }

  private enqueue(
    event: string,
    type: string,
    ids: (number | string)[],
  ): Promise<void> {
    const run = () => this.handle(event, type, ids).catch(logError);
    this.updates = this.updates.then(run, run);
    // Returned so the notifier waits, keeping the index current by the time
    // the saving code continues.
    return this.updates;
  }

  private async handle(
    event: string,
    type: string,
    ids: (number | string)[],
  ): Promise<void> {
    if (this.destroyed) {
      return;
    }
    if (type === "group") {
      if (event === "delete") {
        this.dropMissingLibraries();
      }
      return;
    }
    const itemIDs = ids.map(Number).filter(Number.isInteger);
    for (const itemID of itemIDs) {
      this.touchedDuringBuild?.add(itemID);
    }
    if (event === "delete") {
      itemIDs.forEach((itemID) => this.removeEntry(itemID));
      return;
    }
    if (!["add", "modify", "trash", "restore", "refresh"].includes(event)) {
      return;
    }
    for (const itemID of itemIDs) {
      await this.refreshItem(itemID);
    }
  }

  /** Re-read one item from Zotero and update its entry. */
  private async refreshItem(itemID: number): Promise<void> {
    try {
      const item = (await Zotero.Items.getAsync(itemID)) as Zotero.Item | false;
      if (
        !item ||
        item.deleted ||
        !item.isRegularItem() ||
        item.library?.libraryType === "feed"
      ) {
        this.removeEntry(itemID);
        return;
      }
      this.setEntry(
        itemID,
        item.libraryID,
        parseAcronyms(item.getField("extra") as string),
      );
    } catch (e) {
      logError(e);
    }
  }

  private setEntry(
    itemID: number,
    libraryID: number,
    acronyms: Map<string, string>,
  ): void {
    this.removeEntry(itemID);
    if (!acronyms.size) {
      return;
    }
    this.items.set(itemID, { libraryID, acronyms });
    let library = this.libraries.get(libraryID);
    if (!library) {
      library = new Map();
      this.libraries.set(libraryID, library);
    }
    for (const [organization, acronym] of acronyms) {
      let byAcronym = library.get(organization);
      if (!byAcronym) {
        byAcronym = new Map();
        library.set(organization, byAcronym);
      }
      let itemIDs = byAcronym.get(acronym);
      if (!itemIDs) {
        itemIDs = new Set();
        byAcronym.set(acronym, itemIDs);
      }
      itemIDs.add(itemID);
    }
  }

  private removeEntry(itemID: number): void {
    const entry = this.items.get(itemID);
    if (!entry) {
      return;
    }
    this.items.delete(itemID);
    const library = this.libraries.get(entry.libraryID);
    if (!library) {
      return;
    }
    for (const [organization, acronym] of entry.acronyms) {
      const byAcronym = library.get(organization);
      const itemIDs = byAcronym?.get(acronym);
      itemIDs?.delete(itemID);
      if (byAcronym && itemIDs && !itemIDs.size) {
        byAcronym.delete(acronym);
        if (!byAcronym.size) {
          library.delete(organization);
        }
      }
    }
    if (!library.size) {
      this.libraries.delete(entry.libraryID);
    }
  }

  /** Drop items of libraries that were removed, such as a left group. */
  private dropMissingLibraries(): void {
    for (const [itemID, entry] of this.items) {
      if (!Zotero.Libraries.exists(entry.libraryID)) {
        this.removeEntry(itemID);
      }
    }
  }
}

function sortUsage(byAcronym: Map<string, Set<number>>): AcronymUsage[] {
  return [...byAcronym.entries()]
    .map(([acronym, itemIDs]) => ({
      acronym,
      itemIDs: [...itemIDs].sort((a, b) => a - b),
    }))
    .sort(
      (a, b) =>
        b.itemIDs.length - a.itemIDs.length ||
        compareStrings(a.acronym, b.acronym),
    );
}

/** Locale-independent comparison, so results do not vary between users. */
function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function logError(e: unknown): void {
  Zotero.logError(e instanceof Error ? e : new Error(String(e)));
}
