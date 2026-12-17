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

### Where the code is

```
src/
├── index.tsx                               # registers the design_editor intent
└── intents/design_editor/
    ├── index.tsx                           # renders the app (UI Kit + i18n providers)
    ├── app.tsx                             # panel UI: button, summary, results
    ├── element_card.tsx                    # one card per element
    ├── inspect_design.ts                   # Design Editing API calls (read-only)
    └── __tests__/                          # Jest tests with the SDK's test mocks
styles/components.css                       # panel styles
canva-app.json                              # app manifest: intent + permissions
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
