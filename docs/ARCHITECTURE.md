# Architecture

How the app is split, why, and where the next phases plug in.

## Layers

```
Canva SDK ──► src/canva/ ──► PageSnapshot ──► src/domain/ ──► MapperState / FlyerTemplate
 (openDesign,   (reads; one     (plain data,      (pure TS,         (plain data,
  selection)     writer)         page space)       unit tested)      JSON)
                                                        ▲
                         src/intents/design_editor/ ────┘ UI (React, App UI Kit)
                         src/storage/               ──── TemplateStore (local storage)
```

- **`src/canva/`** is the only code that imports `@canva/design`. `read_page.ts` opens a `current_page` session, copies every element (with group children) into plain `RawElement` objects and returns without `session.sync()`. `apply_product_update.ts` is the only code that writes (see _Writing_ below). Nothing else holds SDK objects, so the rest of the code is testable without Canva and can't modify the design by accident.
- **`src/domain/`** is pure TypeScript with no React and no SDK. It turns the raw tree into page-space geometry (`page_snapshot.ts`), slots (`grid.ts`), per-slot element lists (`detection.ts`), field suggestions (`role_suggestion.ts`) and templates (`template*.ts`, `fingerprint.ts`). It has most of the tests.
- **`src/storage/`** hides where templates live behind the `TemplateStore` interface.
- **`src/intents/design_editor/`** is the UI. `workspace/use_flyer_workspace.ts` holds the shared state (page snapshot, mapper reducer, selected region/slot/element, loaded template and its validation report) for the Grid Mapper and Templates tabs.

## Key decisions

**Elements have no IDs.** The Design Editing API gives no stable element ID, and element order changes when a design is edited. A mapping refers to an element by its key in the current snapshot (`"12"`, or `"12.3"` for a group child) only while that snapshot is loaded. Templates store a **fingerprint** of each mapped element instead: its kind, its box relative to the slot, the kind of text (price, cents, unit, Chinese…), a short text sample, the fill type and whether it sits in a group. Restoring a template finds the best match in each slot (`fingerprint.ts`: ≥ 0.70 accepted, 0.45–0.70 flagged for review, lower = missing). Reading the page again re-matches the current mapping the same way.

**Group geometry.** Group children come back relative to their group. The snapshot composes each group's translation and rotation with its children's. When children fit inside the group's box, the child coordinates are taken as-is; when they spill out but scale evenly, they are scaled to fit; otherwise the child is flagged _group position uncertain_ so a person checks it.

**Slots are derived, not stored.** A region stores its box, rows, columns, gaps and numbering order, plus per-slot overrides (moved box, skipped). Slots and their numbers are recomputed from that, so changing the grid never leaves stale slots, and moving or resizing a region scales its overrides with it.

**Suggestions are advisory.** Field suggestions carry a confidence, reasons and an ambiguity flag. They never replace a confirmed field. The _repeated layout_ step compares each slot with the median position of the same field in the other slots of its region, which fixes most one-off mistakes.

**Validation before use.** `restorePageTemplate` returns a report: `valid`, `needs_review` (page resized, element count changed by > 10%, fields weak or missing, slots removed) or `invalid` (different page shape, or more than half the fields missing). Any later automated update must refuse to write unless the report is valid or every flagged field has been confirmed.

**Template format.** `{"format": "lucky-flyer-templates", "schemaVersion": 1, "exportedAt": "…", "templates": [...]}`. Each template has a store, a variant (season), location keywords, and `pages[]` (one entry now; multi-page later). `parseTemplates` validates the whole file and rejects it on any error. Bump `schemaVersion` and add a migration in `template.ts` for incompatible changes.

## Writing (Phase 3: single product update)

The flow is **resolve → plan → review → re-check → write → verify → sync**:

1. `product_update.ts › resolveProductSlot` restores the template on the current snapshot (`restorePageTemplate`) and, for the slot's text fields, returns either an `ok` target (element key + current text) or a problem: `not_mapped`, `not_confirmed`, `missing`, `weak_match`, `ambiguous` (another candidate scores within 0.05, or detection flagged stacked look-alikes), `locked` (element, an enclosing group, or the page), `not_text`, `empty_text`, `shared`. Page-level problems (`page_locked`, `template_invalid`, `slot_not_found`) block everything.
2. `planProductUpdate` turns the editor's values into `TextChange`s (`role`, `before`, `after`). `price_format.ts` rewrites only the number inside the existing text (`"Reg. $4.99"` → `"Reg. $5.49"`), working in whole cents.
3. The UI shows the plan; the user ticks a confirmation box.
4. `apply_product_update.ts › applyInSession`, inside one `openDesign` session, reads the page again, re-runs resolution and planning, and refuses (`stale`/`blocked`) unless the new plan writes exactly the reviewed texts (`samePlan`; element keys are not compared, since layer order can change). It then finds each SDK element by key, checks it is unlocked text whose plaintext still equals `before`.
5. `writeText` replaces only what changed: `text_edit.ts › planTextEdits` diffs by tokens (words, numbers, single CJK characters), widens pure insertions/deletions by one neighbouring token so every `replaceText` covers existing characters, and `splitAtRegions` keeps a same-length replacement from spanning two formatting regions. Edits are applied last-first.
6. It verifies: `readPlaintext()` must equal `after`, and the formatting at each replaced range must equal the original's. `replaceText`'s optional formatting argument only takes inline properties, so the app passes none and relies on Canva carrying the replaced characters' formatting over; differing inline properties are restored with `formatText`, and a font/size difference with `formatParagraph` only if the whole text used one font and size. Otherwise it returns `formatting_changed`.
7. Only if every write verified does it call `session.sync()`. Returning from the callback without syncing discards all writes made in the session, so a failure leaves the design untouched.

## Next phases: where they plug in

| Feature                                  | Plugs in at                                                                                                                                                                                                                                                                      |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Excel / CSV product data                 | A new `src/data/` module that parses a sheet into `ProductRow` objects (SKU, names, size, prices, pricing rule, badges) and maps rows to slot numbers. Pure, like `domain/`.                                                                                                     |
| SKU image matching                       | A `ProductImageSource` interface (SKU → Canva asset ref), backed first by the user's uploads and later by a backend. Writes go to the field with `FIELD_ROLES.productImage.content === "image"`.                                                                                 |
| Pricing rules (FOR / EACH / LB / KG / %) | A pure `formatPrice(row, rule)` returning the text for `priceDollar`, `priceCents`, `forQuantity`, `unit` and `regularPrice`. The text patterns in `text_patterns.ts` are the read-side counterpart and can verify the result.                                                   |
| Conditional badges                       | `promoBadge` and `locationBadge` are `visibility` fields: show/hide (transparency) per row and store, using the template's `locationKeywords`.                                                                                                                                   |
| Bulk updates                             | Loop the Phase 3 writer over slots in one session: resolve and plan every slot, show one combined review, then write and verify all before a single `session.sync()`. Image fields (`content === "image"`) and badges (`visibility`) need their own writers next to `writeText`. |
| Multi-page flyers                        | `FlyerTemplate.pages[]` already holds one `PageTemplate` per page; the writer opens each page in turn (the API works on the current page).                                                                                                                                       |
| Price verification                       | Read the page again after writing and compare each field's text (via `classifyText`) with the expected row; report mismatches per slot.                                                                                                                                          |
| Shared templates                         | Another `TemplateStore` implementation backed by a server (the starter kit's backend), so templates are shared across computers instead of living in one browser.                                                                                                                |
