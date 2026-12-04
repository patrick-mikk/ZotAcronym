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
  /**
   * Every alert Zotero showed in the document. Zotero reports a failed
   * command this way instead of throwing, so tests check that it is empty.
   */
  alerts: string[] = [];
  async displayAlert(text: string) {
    this.alerts.push(String(text));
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
  /**
   * Open Zotero's real Document Preferences window instead of answering
   * from `docPrefs`. The test then drives the window itself.
   */
  realDocPrefsDialog = false;
  /** The citation dialog's last preview, and the error it threw, if any. */
  lastPreview: string | undefined;
  previewError: unknown;
  /** Called with the edit-bibliography dialog's io, if set. */
  editBibliography: ((io: any) => void | Promise<void>) | undefined;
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
    integration.displayDialog = async (
      url: string,
      options: any,
      io: any,
      ...rest: any[]
    ) => {
      if (url.endsWith("citationDialog.xhtml")) {
        io.citation.citationItems = this.nextItems.map((item) => {
          const cited = Z.Cite.getItem(item.id);
          return {
            id: cited.id,
            uris: cited.cslURIs,
            itemData: cited.cslItemData,
          };
        });
        // The citation dialog shows this preview while the user picks.
        this.previewError = undefined;
        try {
          this.lastPreview = await io.previewFn(io.citation);
        } catch (error) {
          this.lastPreview = undefined;
          this.previewError = error;
        }
        io._acceptDeferred.resolve(() => {});
      } else if (url.endsWith("integrationDocPrefs.xhtml")) {
        if (this.realDocPrefsDialog) {
          return displayDialog.call(integration, url, options, io, ...rest);
        }
        Object.assign(io, this.docPrefs);
      } else if (url.endsWith("editBibliographyDialog.xhtml")) {
        await this.editBibliography?.(io.wrappedJSObject || io);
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
    locale = "en-US",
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
      locale,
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

  /** Alerts the document showed, which is how Zotero reports errors. */
  alerts(docID: string) {
    return this.applications[docID].doc.alerts;
  }

  /** The visible text of every field, in document order. */
  texts(docID: string) {
    return this.applications[docID].doc.fields.map((field) => field.text);
  }
}
