import { assert } from "chai";
import { config } from "../../package.json";
import type { DataApi } from "../../src/data";
import type { AcronymIndex } from "../../src/data/acronymIndex";

/**
 * Item store and library index, used through the running plugin: this test
 * bundle has its own copy of any module it imports, with its own state.
 */

function dataApi(): DataApi {
  const data = (Zotero as any)[config.addonInstance].api.data as DataApi;
  assert.isOk(data, "data layer is running");
  return data;
}

const organization = (name: string, creatorType = "author") => ({
  name,
  creatorType,
});
const person = (firstName: string, lastName: string) => ({
  firstName,
  lastName,
  creatorType: "author",
});
const line = (name: string, acronym: string) =>
  `Author Acronym: ${name} = ${acronym}`;

describe("data layer", function () {
  this.timeout(60000);

  const created: number[] = [];
  let libraryID: number;
  // Unique names keep these tests apart from items other tests leave behind.
  let ORG: string;
  let OTHER: string;

  async function createItem(
    creators: object[],
    extra = "",
    type = "report",
  ): Promise<Zotero.Item> {
    const item = new Zotero.Item(type as any);
    item.setField("title", `Item ${created.length}`);
    item.setCreators(creators as any);
    if (extra) {
      item.setField("extra", extra);
    }
    await item.saveTx();
    created.push(item.id);
    return item;
  }

  async function setExtra(item: Zotero.Item, extra: string) {
    item.setField("extra", extra);
    await item.saveTx();
  }

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    libraryID = Zotero.Libraries.userLibraryID;
    const suffix = Zotero.Utilities.randomString(8);
    ORG = `Test Organization ${suffix}`;
    OTHER = `Other Organization ${suffix}`;
    await dataApi().index.ready;
  });

  after(async function () {
    await Zotero.Items.erase(created);
  });

  describe("item store", function () {
    it("lists organization creators of any type, once, in order", async function () {
      const item = await createItem([
        person("Jane", "Doe"),
        organization(ORG),
        organization(OTHER, "editor"),
        organization(ORG, "contributor"),
      ]);
      assert.deepEqual(dataApi().getOrganizationCreators(item), [ORG, OTHER]);
    });

    it("reads, sets and removes an acronym, keeping other lines", async function () {
      const { getItemAcronym, getItemAcronyms, setItemAcronym } = dataApi();
      const item = await createItem([organization(ORG)], "DOI: 10.1/x");

      assert.isTrue(await setItemAcronym(item, ORG, "TO"));
      assert.equal(item.getField("extra"), `DOI: 10.1/x\n${line(ORG, "TO")}`);
      assert.equal(getItemAcronym(item, ORG), "TO");

      assert.isTrue(await setItemAcronym(item, ORG, "T.O."));
      assert.deepEqual([...getItemAcronyms(item)], [[ORG, "T.O."]]);

      assert.isTrue(await setItemAcronym(item, ORG, null));
      assert.equal(item.getField("extra"), "DOI: 10.1/x");
      assert.isUndefined(getItemAcronym(item, ORG));
    });

    it("does not save when nothing changes", async function () {
      const { setItemAcronym } = dataApi();
      const item = await createItem([organization(ORG)], line(ORG, "TO"));
      const saveTx = item.saveTx;
      let saves = 0;
      item.saveTx = function (this: Zotero.Item, ...args: any[]) {
        saves++;
        return saveTx.apply(this, args as any);
      } as any;
      try {
        assert.isFalse(await setItemAcronym(item, ORG, "TO"));
        assert.isFalse(await setItemAcronym(item, ` ${ORG} `, "TO "));
        assert.isFalse(await setItemAcronym(item, OTHER, null));
        assert.equal(saves, 0);
        assert.isTrue(await setItemAcronym(item, ORG, "X"));
        assert.equal(saves, 1);
      } finally {
        delete (item as any).saveTx;
      }
    });

    it("refuses notes", async function () {
      const note = new Zotero.Item("note");
      note.setNote("A note");
      await note.saveTx();
      created.push(note.id);
      let error: unknown;
      try {
        await dataApi().setItemAcronym(note, ORG, "TO");
      } catch (e) {
        error = e;
      }
      // Errors from the plugin come from another global, so check the text.
      assert.match((error as Error)?.message, /not a regular item/);
      assert.deepEqual(dataApi().getOrganizationCreators(note), []);
      assert.equal(dataApi().getItemAcronyms(note).size, 0);
    });

    it("refuses items that are not editable", async function () {
      const item = await createItem([organization(ORG)]);
      (item as any).isEditable = () => false;
      let error: unknown;
      try {
        await dataApi().setItemAcronym(item, ORG, "TO");
      } catch (e) {
        error = e;
      } finally {
        delete (item as any).isEditable;
      }
      assert.match((error as Error)?.message, /not editable/);
      assert.equal(item.getField("extra"), "");
    });
  });

  describe("library index", function () {
    const index = () => dataApi().index;

    it("is built at startup", async function () {
      await index().ready;
      // Startup ran before these tests, so check a fresh build on the
      // plugin's own class instead, with a trashed item to leave out.
      const name = `${ORG} build`;
      const kept = await createItem([organization(name)], line(name, "BLD"));
      const upper = await createItem(
        [organization(name)],
        `DOI: 10.1/b\nAUTHOR ACRONYM: ${name} = BLD`,
      );
      const trashed = await createItem([organization(name)], line(name, "BLD"));
      trashed.deleted = true;
      await trashed.saveTx();

      const Index = index().constructor as typeof AcronymIndex;
      const fresh = new Index();
      try {
        fresh.start();
        await fresh.ready;
        assert.deepEqual(fresh.getAcronymUsage(libraryID, name), [
          { acronym: "BLD", itemIDs: [kept.id, upper.id] },
        ]);
      } finally {
        fresh.destroy();
      }
      await Zotero.Items.erase([kept.id, upper.id, trashed.id]);
    });

    it("follows add, modify, trash, restore and erase", async function () {
      const name = `${ORG} lifecycle`;
      const item = await createItem([organization(name)], line(name, "LC"));
      await index().flush();
      assert.equal(index().getAcronym(libraryID, name), "LC");

      await setExtra(item, `Note: x\n${line(name, "LC2")}`);
      await index().flush();
      assert.deepEqual(index().getAcronymUsage(libraryID, name), [
        { acronym: "LC2", itemIDs: [item.id] },
      ]);

      item.deleted = true;
      await item.saveTx();
      await index().flush();
      assert.isUndefined(index().getAcronym(libraryID, name));

      item.deleted = false;
      await item.saveTx();
      await index().flush();
      assert.equal(index().getAcronym(libraryID, name), "LC2");

      await Zotero.Items.trashTx([item.id]);
      await index().flush();
      assert.isUndefined(index().getAcronym(libraryID, name));

      await item.eraseTx();
      await index().flush();
      assert.isUndefined(index().getAcronym(libraryID, name));
      assert.notInclude(
        index()
          .listOrganizations(libraryID)
          .map((entry) => entry.organization),
        name,
      );
    });

    it("drops an organization when its line is removed", async function () {
      const name = `${ORG} removed`;
      const item = await createItem([organization(name)], line(name, "RM"));
      await dataApi().setItemAcronym(item, name, null);
      await index().flush();
      assert.deepEqual(index().getAcronymUsage(libraryID, name), []);
    });

    it("reports conflicts and picks the most used acronym", async function () {
      const name = `${ORG} conflict`;
      const a = await createItem([organization(name)], line(name, "BBB"));
      const b = await createItem([organization(name)], line(name, "AAA"));
      await index().flush();
      // A tie goes to the alphabetically first acronym.
      assert.equal(index().getAcronym(libraryID, name), "AAA");

      const c = await createItem([organization(name)], line(name, "BBB"));
      await index().flush();
      assert.equal(index().getAcronym(libraryID, name), "BBB");

      const conflict = index()
        .getConflicts(libraryID)
        .find((entry) => entry.organization === name);
      assert.deepEqual(conflict, {
        organization: name,
        acronyms: [
          { acronym: "BBB", itemIDs: [a.id, c.id].sort((x, y) => x - y) },
          { acronym: "AAA", itemIDs: [b.id] },
        ],
      });

      await dataApi().setItemAcronym(b, name, "BBB");
      await index().flush();
      assert.notInclude(
        index()
          .getConflicts(libraryID)
          .map((entry) => entry.organization),
        name,
      );
      assert.include(
        index()
          .listOrganizations(libraryID)
          .map((entry) => entry.organization),
        name,
      );
    });

    it("keeps libraries apart", async function () {
      const name = `${ORG} library`;
      await createItem([organization(name)], line(name, "LIB"));
      await index().flush();
      assert.equal(index().getAcronym(libraryID, name), "LIB");
      assert.isUndefined(index().getAcronym(libraryID + 1000, name));
      assert.deepEqual(index().listOrganizations(libraryID + 1000), []);
    });

    it("finds items with the organization but no acronym line", async function () {
      const name = `${ORG} missing`;
      await createItem([organization(name)], line(name, "MS"));
      const bare = await createItem([organization(name)], "DOI: 10.1/y");
      const editor = await createItem([
        person("Jane", "Doe"),
        organization(name, "editor"),
      ]);
      const otherLine = await createItem(
        [organization(name), organization(OTHER)],
        line(OTHER, "OO"),
      );
      await createItem([person("Org", name)]);
      const trashed = await createItem([organization(name)]);
      await Zotero.Items.trashTx([trashed.id]);

      const missing = await index().findItemsMissingAcronym(libraryID, name);
      assert.sameMembers(
        missing.map((item) => item.id),
        [bare.id, editor.id, otherLine.id],
      );
    });

    it("applies an acronym to every item missing it", async function () {
      const name = `${ORG} apply`;
      await createItem([organization(name)], line(name, "AP"));
      const different = await createItem(
        [organization(name)],
        line(name, "XX"),
      );
      const bare = await createItem([organization(name)], "DOI: 10.1/z");
      const second = await createItem([organization(name, "editor")]);

      const changed = await index().applyToAll(libraryID, name, "AP");
      assert.equal(changed, 2);
      assert.equal(bare.getField("extra"), `DOI: 10.1/z\n${line(name, "AP")}`);
      assert.equal(second.getField("extra"), line(name, "AP"));
      // Items with a different acronym are conflicts, not missing items.
      assert.equal(different.getField("extra"), line(name, "XX"));

      await index().flush();
      assert.equal(index().getAcronymUsage(libraryID, name)[0].acronym, "AP");
      assert.equal(
        index().getAcronymUsage(libraryID, name)[0].itemIDs.length,
        3,
      );
      assert.equal(await index().applyToAll(libraryID, name, "AP"), 0);
      assert.deepEqual(
        await index().findItemsMissingAcronym(libraryID, name),
        [],
      );

      let error: unknown;
      try {
        await index().applyToAll(libraryID, name, " ");
      } catch (e) {
        error = e;
      }
      assert.match((error as Error)?.message, /Acronym is empty/);
    });

    describe("setForOrganization", function () {
      let group: Zotero.Group | undefined;

      after(async function () {
        if (group) {
          await group.eraseTx();
        }
      });

      async function createGroup(): Promise<Zotero.Group> {
        const created = new Zotero.Group();
        created.id = Zotero.Utilities.rand(100000, 1000000);
        created.name = `ZotAcronym test group ${created.id}`;
        created.description = "";
        created.editable = true;
        created.filesEditable = true;
        created.version = 0;
        await created.saveTx();
        return created;
      }

      it("sets one acronym on every item by the organization", async function () {
        const name = `${ORG} everywhere`;
        const other = `${OTHER} everywhere`;
        const same = await createItem([organization(name)], line(name, "EV"));
        const different = await createItem(
          [organization(name)],
          `DOI: 10.1/d\n${line(name, "XX")}\n${line(other, "OO")}`,
        );
        const bare = await createItem([
          person("Jane", "Doe"),
          organization(name, "editor"),
        ]);
        const otherOnly = await createItem(
          [organization(other)],
          line(other, "OO"),
        );
        // A person with the name as last name is not the organization.
        const personItem = await createItem([person("Org", name)]);
        const trashed = await createItem(
          [organization(name)],
          line(name, "TR"),
        );
        await Zotero.Items.trashTx([trashed.id]);
        const note = new Zotero.Item("note");
        note.setNote(name);
        await note.saveTx();
        created.push(note.id);

        assert.equal(
          await index().setForOrganization(libraryID, name, " EV "),
          2,
        );
        assert.equal(same.getField("extra"), line(name, "EV"));
        assert.equal(
          different.getField("extra"),
          `DOI: 10.1/d\n${line(name, "EV")}\n${line(other, "OO")}`,
        );
        assert.equal(bare.getField("extra"), line(name, "EV"));
        assert.equal(otherOnly.getField("extra"), line(other, "OO"));
        assert.equal(personItem.getField("extra"), "");
        assert.equal(trashed.getField("extra"), line(name, "TR"));

        await index().flush();
        assert.deepEqual(index().getAcronymUsage(libraryID, name), [
          {
            acronym: "EV",
            itemIDs: [same.id, different.id, bare.id].sort((a, b) => a - b),
          },
        ]);
        // Nothing left to change.
        assert.equal(
          await index().setForOrganization(libraryID, name, "EV"),
          0,
        );
      });

      it("removes the acronym from every item when cleared", async function () {
        const name = `${ORG} clear`;
        const other = `${OTHER} clear`;
        const a = await createItem([organization(name)], line(name, "CL"));
        const b = await createItem(
          [organization(name), organization(other)],
          `${line(name, "C.L.")}\n${line(other, "OC")}`,
        );
        const c = await createItem([organization(name)]);
        const trashed = await createItem(
          [organization(name)],
          line(name, "CL"),
        );
        await Zotero.Items.trashTx([trashed.id]);

        assert.equal(
          await index().setForOrganization(libraryID, name, null),
          2,
        );
        assert.equal(a.getField("extra"), "");
        assert.equal(b.getField("extra"), line(other, "OC"));
        assert.equal(c.getField("extra"), "");
        assert.equal(trashed.getField("extra"), line(name, "CL"));
        await index().flush();
        assert.isUndefined(index().getAcronym(libraryID, name));
        assert.equal(index().getAcronym(libraryID, other), "OC");
        assert.equal(await index().setForOrganization(libraryID, name, ""), 0);
      });

      it("leaves other libraries alone", async function () {
        const name = `${ORG} libraries`;
        group = await createGroup();
        const mine = await createItem([organization(name)], line(name, "ML"));
        const theirs = new Zotero.Item("report");
        theirs.libraryID = group.libraryID;
        theirs.setField("title", "Group item");
        theirs.setCreators([organization(name)] as any);
        theirs.setField("extra", line(name, "GL"));
        await theirs.saveTx();

        assert.equal(
          await index().setForOrganization(libraryID, name, "NEW"),
          1,
        );
        assert.equal(mine.getField("extra"), line(name, "NEW"));
        assert.equal(theirs.getField("extra"), line(name, "GL"));

        assert.equal(
          await index().setForOrganization(group.libraryID, name, null),
          1,
        );
        assert.equal(theirs.getField("extra"), "");
        assert.equal(mine.getField("extra"), line(name, "NEW"));
      });

      it("refuses invalid acronyms and read-only libraries", async function () {
        const name = `${ORG} refused`;
        const item = await createItem([organization(name)], line(name, "RF"));
        const failure = async (run: () => Promise<unknown>) => {
          try {
            await run();
          } catch (e) {
            return (e as Error).message;
          }
          return "";
        };
        assert.match(
          await failure(() =>
            index().setForOrganization(libraryID, name, "A=B"),
          ),
          /must not contain/,
        );
        assert.match(
          await failure(() =>
            index().setForOrganization(libraryID, name, "A\nB"),
          ),
          /must not contain/,
        );
        assert.match(
          await failure(() => index().setForOrganization(libraryID, " ", "A")),
          /empty/,
        );
        const library = Zotero.Libraries.get(libraryID) as any;
        const descriptor = Object.getOwnPropertyDescriptor(library, "editable");
        Object.defineProperty(library, "editable", {
          configurable: true,
          get: () => false,
        });
        try {
          assert.match(
            await failure(() =>
              index().setForOrganization(libraryID, name, "X"),
            ),
            /read-only/,
          );
        } finally {
          if (descriptor) {
            Object.defineProperty(library, "editable", descriptor);
          } else {
            delete library.editable;
          }
        }
        assert.equal(item.getField("extra"), line(name, "RF"));
      });

      it("writes in one transaction", async function () {
        const name = `${ORG} transaction`;
        await createItem([organization(name)]);
        await createItem([organization(name)]);
        const executeTransaction = Zotero.DB.executeTransaction;
        let transactions = 0;
        Zotero.DB.executeTransaction = function (this: any, ...args: any[]) {
          transactions++;
          return executeTransaction.apply(this, args as any);
        } as any;
        try {
          assert.equal(
            await index().setForOrganization(libraryID, name, "TX"),
            2,
          );
        } finally {
          Zotero.DB.executeTransaction = executeTransaction;
        }
        assert.equal(transactions, 1);
      });
    });

    it("stops updating once destroyed", async function () {
      const name = `${ORG} destroyed`;
      const Index = index().constructor as typeof AcronymIndex;
      const fresh = new Index();
      fresh.start();
      await fresh.ready;
      fresh.destroy();
      await createItem([organization(name)], line(name, "DS"));
      await fresh.flush();
      assert.isUndefined(fresh.getAcronym(libraryID, name));
      await index().flush();
      assert.equal(index().getAcronym(libraryID, name), "DS");
    });
  });
});
