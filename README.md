# Lucky Automation App

A Canva app that will automate weekly supermarket flyers from existing Canva designs.

Built with the official [Canva Apps SDK starter kit](https://github.com/canva-sdks/canva-apps-sdk-starter-kit) (the `hello_world` template that `canva apps create` generates), React, TypeScript and the [Design Editing API](https://www.canva.dev/docs/apps/design-editing/).

## Phase 1: Element inspector (read-only)

The app panel has one button, **Inspect current page**. It reads the page you are looking at and lists every element on it, including elements inside groups:

| Shown for each element                                         | Source in the Design Editing API                      |
| -------------------------------------------------------------- | ----------------------------------------------------- |
| Type: `text`, `rect`, `shape`, `group`, `embed`, `unsupported` | `element.type`                                        |
| Text content (text elements)                                   | `element.text.readPlaintext()`                        |
| Position on the page (x, y in px)                              | `element.left`, `element.top` (+ group offset)        |
| Position inside its group (group children only)                | `element.left`, `element.top`                         |
| Size (width × height in px)                                    | `element.width`, `element.height`                     |
| Rotation, transparency (when not 0)                            | `element.rotation`, `element.transparency`            |
| Fill: `image`, `video` or a hex color                          | `fill.mediaContainer.ref` / `fill.colorContainer.ref` |
| Locked flag, path count, group size, embed URL                 | `locked`, `paths.count()`, `contents.count()`, `url`  |

It also shows the page size and a count of elements by type.

**The design is never modified.** The app opens a session with `openDesign({ type: "current_page" }, …)`, copies what it needs into plain objects, and returns without calling `session.sync()`. Canva only applies changes when `sync()` is called, so nothing is written. A unit test checks that `sync` is never called.

### What the API can and can't see

- **Page types:** the Design Editing API reads fixed-size pages (posters, flyers, social posts, presentations) and whiteboards. Docs pages are reported as unsupported.
- **Images** placed on the page come back as `rect` elements with an `image` fill.
- **Anything the API doesn't model yet** (for example tables or charts) comes back as `unsupported`. Its position and size are still listed, but not its content. Running the inspector on your real flyer templates will show which parts of them are readable.
- **Group children:** the API gives their position relative to the group. The "position on the page" is group position + child position, which is exact unless the group itself is rotated.

## Phase 2: Grid Mapper and templates (read-only)

The panel now has three tabs. **Inspector** is the Phase 1 tool, unchanged. **Grid Mapper** and **Templates** teach the app where each product sits on a flyer page and which element holds each product field, then save that as a reusable template.

Nothing here writes to the design either: every read opens a session and returns without `session.sync()`, and mappings live only in the app panel (and in the browser's local storage when you save a template).

### Grid Mapper tab

1. **Read page.** The app reads every element on the current page (with nested groups) and draws a miniature of it: images grey, text light blue, shapes amber, groups outlined in purple. Elements already mapped to a field turn green.
2. **Regions mode: draw the product areas.** Drag on the miniature to draw a rectangle around a block of product cards. Drag a region to move it, drag its corner handle to resize it, or use the arrow keys (Shift = 10 px). Set **rows**, **columns**, the **horizontal/vertical gap** and the numbering order (across rows or down columns). Draw as many regions as the page needs; an irregular layout is just several regions.
3. **Slots mode: fix individual slots.** Click a slot to move or resize it on its own (X/Y/W/H), **Reset to grid**, or **Skip** it (e.g. a space taken by an ad). Slot numbers run across all regions and skip skipped slots.
4. **Fields mode: map the product fields.** Click a slot. The elements detected in it get yellow outlines (orange = needs a look) and are listed under **Detected elements**. Press **Suggest fields** (one slot) or **Suggest fields for all slots**; then for each field confirm the suggestion, pick another element from the list, or click an element on the miniature (or select it in Canva, outlined in blue) and assign it.

**Product fields:** product image, English name, Chinese name, size, regular price, price dollars, price cents, FOR quantity, unit, promotional badge, location badge.

**How elements are detected.** Each element's page-space box is computed through its group (the API gives group children relative positions; rotation is applied). An element belongs to a slot when at least 70% of it is inside. Left out, and listed under the slot: shared backgrounds and frames much larger than the slot, groups spanning several slots, and elements mostly outside. Flagged for review: elements only partly inside, elements straddling two slots, near-duplicates stacked on each other, and group children whose position can't be worked out exactly.

**How fields are suggested.** From the text itself (`$`, `¢`, `Reg.`, `2 FOR`, `/lb`, `磅`, `450g`, Chinese vs English, sale words, your location words), from formatting (font size, bold, strikethrough), from position (cents are the small number beside the big dollar number; the name is the largest text), and from the repeated layout (fields that sit in the same spot in other slots of the region score higher). Each suggestion shows its reasons and a match %. Suggestions never replace a field you confirmed. **Copy layout to region / all slots** copies the confirmed mapping of one slot to the others by matching element shape and position.

**Location badge words** (e.g. `Calgary, Edmonton, 仅限`) decide which badges count as location-specific badges.

### Templates tab

- **Save** the regions, slots and field mapping with a name, store and variant/season (e.g. _Calgary_ / _Christmas_), or **Update** the template you loaded. Templates are listed by store.
- **Load and check** restores a template on the page you are looking at and validates it: each field is found again by its fingerprint (element type, position and size inside the slot, kind of text, fill), not by element order, because Canva gives elements no stable IDs and their order changes when a design is edited. The report says whether the template matches, needs review (page resized, content changed, a field missing or only weakly matched; **Show** jumps to the slot) or doesn't fit this page.
- When you **Read page again** after editing the design, the mapping is carried over the same way and the report tells you what to review.
- **Export / import JSON** to back up templates or move them between computers. Saved templates are stored in this browser only, so export them before clearing site data or switching browsers. An import with any error is rejected whole; importing a template with the same ID updates it.

### What this phase does not do yet

No spreadsheet import and no automatic flyer updates: the design is never changed. Those come next, on top of the templates made here; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Test it in Canva without downloading the source code

GitHub builds the app on every push (workflow **Build app bundle**, `.github/workflows/build.yml`): it runs lint, type checks, format check, unit tests and the production build, and keeps the bundle as a download.

1. On GitHub, open the repository's **Actions** tab, choose **Build app bundle** and click the latest green run for the branch you want (`main`, or a `claude/...` branch). You can also start a run with **Run workflow**.
2. At the bottom of the run's **Summary** page, under **Artifacts**, download **canva-app-bundle**. It is a zip; extract it to get `app.js` (and `messages_en.json`).
3. In the [Canva Developer Portal](https://www.canva.com/developers/apps), open your app and upload `app.js` as its JavaScript bundle, the same way you uploaded the Phase 1 bundle (replace the previous file).
4. Make sure the app has the **Read design content** permission (it is in `canva-app.json`; already set if Phase 1 worked).
5. Click **Preview** to open the app in a design, open one of your flyers, and work through the checklist below.

**Checklist on a real flyer**

- [ ] **Inspector** still lists the elements as in Phase 1.
- [ ] **Grid Mapper → Read page**: the miniature looks like the page.
- [ ] Draw a region over one block of cards; set rows/columns until the dashed slots sit on the cards; adjust gaps.
- [ ] **Fields → Suggest fields for all slots**; open a few slots and check the suggestions, especially cards built from groups, cards with badges and FOR/LB prices. Note anything wrong.
- [ ] Select a price in Canva: the matching element is outlined in blue in the miniature, and you can assign it to a field.
- [ ] **Templates**: save with store and variant, **Start a new mapping**, then **Load and check**: it should say the template matches.
- [ ] Duplicate the flyer page (or the design), change a few prices, move a card slightly, then **Load and check** there: moved or changed fields are reported for review, not silently lost.
- [ ] **Export all templates as JSON**, delete the template, import the JSON back.
- [ ] The design itself is unchanged (no edits in Canva's version history).

Templates you save live in the app's browser storage, which usually survives uploading a new bundle, but export JSON before testing a new version to be safe.

If something maps badly on a real Lucky flyer, the most useful report is a screenshot of the Grid Mapper with the slot selected and the **Detected elements** list.

## Where the code is

```
src/
├── index.tsx                         # registers the design_editor intent
├── domain/                           # pure TypeScript, no SDK imports, unit tested
│   ├── geometry.ts                   # boxes, transforms, rotation
│   ├── page_snapshot.ts              # element tree → page-space boxes
│   ├── grid.ts                       # regions → numbered slots
│   ├── detection.ts                  # elements per slot, exclusions, review flags
│   ├── roles.ts                      # the product fields
│   ├── text_patterns.ts              # price/size/unit/badge text patterns
│   ├── role_suggestion.ts            # field suggestions + repeated-layout consensus
│   ├── fingerprint.ts                # find an element again without IDs
│   ├── template.ts                   # template JSON schema, import validation
│   ├── template_mapping.ts           # save/restore/validate templates on a page
│   └── mapper_state.ts               # mapper reducer (regions, slots, fields)
├── canva/                            # the only code that calls the SDK
│   ├── read_page.ts                  # openDesign, read-only
│   └── use_canva_selection.ts        # selection.registerOnChange
├── storage/template_store.ts         # templates in local storage
└── intents/design_editor/
    ├── app.tsx                       # tabs
    ├── inspector/                    # Phase 1 inspector
    ├── workspace/                    # shared page + mapping + template state
    ├── grid_mapper/                  # miniature, region/slot/field panels
    └── templates/                    # save, load and check, import/export
styles/components.css                 # panel styles
canva-app.json                        # app manifest: intent + permissions
.github/workflows/build.yml           # CI: checks + downloadable bundle
docs/ARCHITECTURE.md                  # design notes and next phases
```

## Run it in Developer Preview on Windows

### 1. Install the tools (once)

1. **Node.js 24 LTS.** Either install it from [nodejs.org](https://nodejs.org/), or use [nvm-windows](https://github.com/coreybutler/nvm-windows) in PowerShell:

   ```powershell
   nvm install 24
   ```

   ```powershell
   nvm use 24
   ```

   nvm-windows does not read `.nvmrc`, so pick the version by number. Node 22, 24 and 26 all work. Check with `node -v` and `npm -v` (npm 10 or 11).

2. **Git for Windows** from [git-scm.com](https://git-scm.com/download/win).

3. **The Canva CLI** (optional but recommended: it links the project to your app and opens previews):

   ```powershell
   npm install -g @canva/cli@latest
   ```

   ```powershell
   canva login
   ```

   `canva login` opens a browser window to sign in to Canva and approve the CLI.

> **PowerShell says "running scripts is disabled on this system"?** That's PowerShell's execution policy blocking `npm.ps1`. Allow locally installed scripts for your user, then reopen PowerShell:
>
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```
>
> Or run the same commands in **Command Prompt** (`cmd.exe`) instead.

### 2. Get the code and install dependencies

```powershell
git clone https://github.com/khoatran1605/lucky-automation-app.git
```

```powershell
cd lucky-automation-app
```

```powershell
npm install
```

`npm install` also creates a `.env` file from `.env.template`.

### 3. Create the app in the Canva Developer Portal (once)

1. Go to [canva.com/developers/apps](https://www.canva.com/developers/apps) and click **Create an app**. Pick **Team** (only your Canva team can use it) or **Public**; either works for Developer Preview. Name it and accept the terms.
2. Connect the project to that app, either way:
   - **CLI:** in the project folder run `canva apps link`, pick the app, and confirm. It writes `CANVA_APP_ID` and `CANVA_APP_ORIGIN` into `.env`.
   - **Browser:** in the app's page open **Security → Credentials → .env file**, copy the contents, and paste them into the project's `.env` file.
3. Give the app the permissions and intent in `canva-app.json`: **Read design content** (`canva:design:content:read`), **Modify design content** (`canva:design:content:write`) and the **Design Editor** intent.
   - **CLI:** `canva apps config push` sends `canva-app.json` to the Developer Portal (`canva apps config status` shows whether they match).
   - **Browser:** turn on the same permissions in the app's **Permissions** settings.

   Phase 1 only reads, which needs the read permission. The write permission is there for the next phases.

### 4. Start the development server

```powershell
npm start
```

You should see `Frontend: http://localhost:8080` and `ready`. If Windows Defender Firewall asks about Node.js, allowing **Private networks** is enough (Canva loads the bundle from your own browser, not over the network).

Leave this window open. Opening <http://localhost:8080> directly only shows the JavaScript bundle; the app runs inside the Canva editor.

### 5. Preview the app in Canva

1. In the Developer Portal, open your app → **App source** → choose **Development URL** and enter `http://localhost:8080`.
2. Click **Preview**. Canva opens the editor in a new tab. Click **Open** the first time.
   With the CLI linked, you can instead run `canva apps preview` in a second terminal.
3. Open one of your existing flyer designs (or create a poster/flyer), select your app in the side panel, and click **Inspect current page**.

Use Chrome or Edge. They allow `https://www.canva.com` to load scripts from `http://localhost`. Safari doesn't; see the [starter kit's HTTPS notes](https://github.com/canva-sdks/canva-apps-sdk-starter-kit#previewing-apps-in-safari) if you need it.

### 6. (Optional) Hot Module Replacement

So code changes show up without reloading the app:

1. In `.env`, set `CANVA_APP_ORIGIN` to the value from **Security → Credentials** (the CLI's `canva apps link` already does this) and set `CANVA_HMR_ENABLED=TRUE`.
2. Stop the server (`Ctrl + C`), run `npm start` again, and reload the app in Canva once.

### Troubleshooting

| Problem                                  | Fix                                                                                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App panel is blank or says it can't load | Check `npm start` is still running and the Development URL is exactly `http://localhost:8080`. Port 8080 in use? Set `CANVA_FRONTEND_PORT=8081` in `.env` and update the Development URL. |
| "This page type is not supported"        | You're on a Docs page. Try a poster, flyer, social post or presentation.                                                                                                                  |
| Error mentioning permissions             | Run `canva apps config push` (or enable **Read design content** in the Developer Portal), then close and reopen the app.                                                                  |
| `canva apps doctor`                      | Runs the CLI's diagnostics on the project and suggests fixes.                                                                                                                             |

## Scripts

| Command              | What it does                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `npm start`          | Development server on <http://localhost:8080>                                                   |
| `npm test`           | Jest unit tests (SDK calls are mocked)                                                          |
| `npm run lint:check` | ESLint (incl. Canva's app rules) + TypeScript                                                   |
| `npm run format`     | Prettier                                                                                        |
| `npm run build`      | Production bundle in `dist/` (`app.js` + `messages_en.json`) for upload to the Developer Portal |

## References

- [Canva Apps quickstart](https://www.canva.dev/docs/apps/quickstart/)
- [Design Editing API](https://www.canva.dev/docs/apps/design-editing/)
- [Canva CLI](https://www.canva.dev/docs/apps/canva-cli/)
- [App UI Kit](https://www.canva.dev/docs/apps/app-ui-kit/)
