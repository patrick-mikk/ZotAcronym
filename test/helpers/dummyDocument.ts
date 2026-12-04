/**
 * A stand-in word processor for driving Zotero's integration code in tests.
 *
 * Adapted from the DocumentPluginDummy in Zotero's own test suite
 * (test/tests/integrationTest.js, AGPL-3.0). It implements the interface
 * that the Word, LibreOffice and Google Docs integrations implement, with
 * the document held in memory.
 */

const Z = Zotero as any;

export class DummyField {
  code = "";
  // Zotero expects new fields to hold placeholder text.
  text = "{Placeholder}";
  wrappedJSObject = this;
  constructor(public doc: DummyDocument) {}
  async delete() {
    this.doc.fields = this.doc.fields.filter((field) => field !== this);
  }
  async removeCode() {
    this.code = "";
  }
  async select() {}
  async setText(text: string) {
    this.text = text;
  }
  async getText() {
    return this.text;
  }
  async setCode(code: string) {
    this.code = code;
  }
  async getCode() {
    return this.code;
  }
  async equals(field: DummyField) {
    return this === field;
  }
  async getNoteIndex() {
    return this.doc.noteStyle ? this.doc.fields.indexOf(this) + 1 : 0;
  }
  async isAdjacentToNextField() {
    return false;
  }
}

export class DummyDocument {
  fields: DummyField[] = [];
  data = "";
  /** Where the next inserted field goes. Defaults to the end. */
  insertAt: number | undefined;
  noteStyle = false;
  async displayAlert() {
    return 0;
  }
  async activate() {}
  async canInsertField() {
    return true;
  }
  async cursorInField() {
    return false;
  }
  async getDocumentData() {
    return this.data;
  }
  async setDocumentData(data: string) {
    this.data = data;
  }
  async insertField(_fieldType: string, _noteType: number) {
    const field = new DummyField(this);
    this.fields.splice(this.insertAt ?? this.fields.length, 0, field);
    this.insertAt = undefined;
    return field;
  }
  async insertText() {}
  async getFields() {
    return Array.from(this.fields);
  }
  async setBibliographyStyle() {}
  async convert() {}
  async cleanup() {}
  async complete() {}
  async exportDocument() {}
  async importDocument() {}
}

export class DummyApplication {
  doc = new DummyDocument();
  primaryFieldType = "Field";
  secondaryFieldType = "Bookmark";
  supportedNotes = ["footnotes", "endnotes"];
  supportsImportExport = false;
  supportsTextInsertion = false;
  supportsCitationMerging = false;
  constructor(public outputFormat: string) {}
  async getActiveDocument() {
    return this.doc;
  }
  async getDocument() {
    return this.doc;
  }
  QueryInterface() {
    return this;
  }
}

/**
 * Runs integration commands against dummy documents, answering Zotero's
 * dialogs from code.
 *
 * It replaces Zotero.Integration.displayDialog with a stub. The plugin's
 * adapter, installed by the running plugin at startup, hooks whatever
 * displayDialog is current during setDocPrefs, so it sees this stub.
 */
export class IntegrationHarness {
  applications: Record<string, DummyApplication> = {};
  /** Items the citation dialog "picks" for the next addEditCitation. */
  nextItems: Zotero.Item[] = [];
  /** Values the Document Preferences dialog "returns". */
  docPrefs: Record<string, any> = {};
  private restore: Array<() => void> = [];

  install() {
    const integration = Z.Integration;
    const getApplication = integration.getApplication;
    const displayDialog = integration.displayDialog;
    const show = integration.Progress.prototype.show;
    integration.getApplication = (
      _agent: string,
      _command: string,
      docID: string,
    ) => this.applications[docID];
    integration.displayDialog = async (url: string, _options: any, io: any) => {
      if (url.endsWith("citationDialog.xhtml")) {
        io.citation.citationItems = this.nextItems.map((item) => {
          const cited = Z.Cite.getItem(item.id);
          return {
            id: cited.id,
            uris: cited.cslURIs,
            itemData: cited.cslItemData,
          };
        });
        try {
          await io.previewFn(io.citation);
        } catch {
          // The preview is not part of what these tests check.
        }
        io._acceptDeferred.resolve(() => {});
      } else if (url.endsWith("integrationDocPrefs.xhtml")) {
        Object.assign(io, this.docPrefs);
      }
    };
    integration.Progress.prototype.show = function () {};
    this.restore.push(() => {
      integration.getApplication = getApplication;
      integration.displayDialog = displayDialog;
      integration.Progress.prototype.show = show;
    });
  }

  uninstall() {
    this.restore.forEach((fn) => fn());
    this.restore = [];
  }

  /** Create a document with no Zotero data, as a new document is. */
  createEmptyDocument(docID: string, outputFormat = "rtf") {
    const application = new DummyApplication(outputFormat);
    this.applications[docID] = application;
    return application.doc;
  }

  /** Create a document that already has its preferences set. */
  async createDocument(
    docID: string,
    styleID: string,
    prefs: Record<string, any> = {},
    outputFormat = "rtf",
  ) {
    const application = new DummyApplication(outputFormat);
    const style = Zotero.Styles.get(styleID);
    application.doc.noteStyle = style.class === "note";
    const data = new Z.Integration.DocumentData();
    data.prefs = {
      noteType: application.doc.noteStyle ? 1 : 0,
      fieldType: "Field",
      automaticJournalAbbreviations: false,
      ...prefs,
    };
    data.style = {
      styleID,
      locale: "en-US",
      hasBibliography: true,
      bibliographyStyleHasBeenSet: true,
    };
    data.sessionID = Zotero.Utilities.randomString(10);
    application.doc.data = data.serialize();
    this.applications[docID] = application;
    return application.doc;
  }

  exec(command: string, docID: string) {
    return Z.Integration.execCommand("dummy", command, docID);
  }

  /** Insert a citation of the given items. `at` is the position in the document. */
  async cite(docID: string, items: Zotero.Item[], at?: number) {
    this.nextItems = items;
    this.applications[docID].doc.insertAt = at;
    await this.exec("addEditCitation", docID);
  }

  /** The session ID stored in a document. */
  sessionID(docID: string): string | undefined {
    const match = /session id="([^"]+)"|"sessionID":"([^"]+)"/.exec(
      this.applications[docID].doc.data,
    );
    return match?.[1] || match?.[2];
  }

  /** Zotero's cached session for a document. */
  session(docID: string): any {
    const sessionID = this.sessionID(docID);
    return sessionID ? Z.Integration.sessions[sessionID] : undefined;
  }

  /** The document's preferences, as stored in the document. */
  storedPrefs(docID: string): Record<string, unknown> {
    return new Z.Integration.DocumentData(this.applications[docID].doc.data)
      .prefs;
  }

  /**
   * Drop Zotero's cached session for a document, so the next command reads
   * everything back from the document, as on another computer.
   */
  forgetSession(docID: string) {
    const sessionID = this.sessionID(docID);
    if (sessionID) {
      delete Z.Integration.sessions[sessionID];
    }
  }

  /** The visible text of every field, in document order. */
  texts(docID: string) {
    return this.applications[docID].doc.fields.map((field) => field.text);
  }
}
