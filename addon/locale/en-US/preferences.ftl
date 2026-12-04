pref-documents-title = Documents
pref-default-enabled =
    .label = Use acronyms for organization authors in new documents
pref-default-enabled-description = You can change this for each document in its Zotero document preferences.
pref-library-title = Acronyms in { $library }
pref-library-description = Organizations that have an acronym on at least one item. “Items” counts the items that have the acronym, “Missing” the items by that organization without one. To change an organization’s acronym, edit it in the Author Acronyms section of any item by that organization. The change is made on all its items.
pref-library-empty = No organization has an acronym yet. Add one in the Author Acronyms section of an item by that organization.
pref-library-table-label = Organizations with acronyms
pref-library-column-organization = Organization
pref-library-column-acronym = Acronym
pref-library-column-with = Items
pref-library-column-without = Missing
pref-library-apply-select =
    .label = Add acronym to items without one
pref-library-apply =
    .label =
        { $count ->
            [0] All items by this organization have an acronym
            [one] Add “{ $acronym }” to 1 item without an acronym
           *[other] Add “{ $acronym }” to { $count } items without an acronym
        }
pref-library-applied =
    { $count ->
        [0] No items changed. Every item by { $organization } already has an acronym.
        [one] Added “{ $acronym }” to 1 item by { $organization }.
       *[other] Added “{ $acronym }” to { $count } items by { $organization }.
    }
pref-library-apply-failed = The acronym could not be added: { $message }
pref-conflicts-title = Conflicting acronyms
pref-conflicts-description = These organizations have different acronyms on different items, so citations can show the same organization in two forms. Adding an acronym to items without one uses the most common acronym. To fix a conflict, open an item by that organization, enter the acronym you want in its Author Acronyms section and press Enter. It replaces the other acronyms on all its items.
pref-conflict-usage =
    { $count ->
        [one] { $acronym } (1 item)
       *[other] { $acronym } ({ $count } items)
    }
pref-conflict-line = { $organization }: { $usages }
