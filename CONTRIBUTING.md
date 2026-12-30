# Contributing an app

Anyone can send an app to the Store. You open a pull request to this repository, the checks run on it,
the maintainer reviews it, and once it's merged it's in the Store.

## 1. Make it

Make the app in Papertop. In PtCode, New App gives you a package that already runs sandboxed, the same
way a Store app runs. Run it with ⌘/Ctrl+Enter as you work. An app is a folder with an `app.json` and the
files it lists.

The apps in `apps/` came with Papertop until version 1.15. Each one shows how to do something:

| To see | Read |
| --- | --- |
| a board game with an engine in a worker, saved games, a win tally | `apps/chess`, `apps/checkers` |
| an arcade game on a canvas, game full screen, pausing when minimized | `apps/boxing`, `apps/bricks`, `apps/nonogram` |
| the word list, a daily puzzle, sharing a result as a challenge link | `apps/wordguess`, `apps/worddice`, `apps/sudoku` |
| documents with a File menu (open, save, export, unsaved changes) | `apps/whiteboard` (`"requires": ["office"]`) |
| files in a folder of the user's (asked for in `permissions`), kept up to date | `apps/flashcards` |
| saving where the user picks, opening a file type | `apps/piano` |
| a web API, links that open in a tab | `apps/wiki`, `apps/radio` |

Inside its frame, the app talks to Papertop through `window.papertop`. The SDK calls all return promises.

- **Files:** `papertop.fs` has `read`, `write`, `list`, `exists`, `stat`, `mkdir`, `move`, `remove`,
  `trash`, `uniqueName` and `onChange`. Paths starting with `~` are the app's own data folder; other
  places need a permission. `papertop.files.open` and `.save` show the Open and Save sheets, `.reveal`
  shows a file in Files, `.openWith` opens it in another app and `.download` saves it to the computer.
- **Storage:** `localStorage` works as usual. It's kept in the app's data folder.
- **Other calls:** `papertop.notify`, `papertop.share` (a result card with a link back to the app),
  `papertop.openUrl` (a web page in a new tab), `papertop.window`, and `papertop.args` (a file the app
  was opened with arrives as `args.file`). `papertop.on('theme' | 'args' | ...)` listens for changes.
- **The kit**, the same helpers Papertop's own apps use. `papertop.registerApp({ launch(win, args) })`
  gives you a window object with `el`, `body`, `setTitle`, `setDirty`, `resize`, `setImmersive`,
  `minimized`, `close` and events (`focus`, `resize`, `args`, `immersive`, `beforeclose`, `close`).
  Building blocks: `h` (makes elements), `icon`, `glyph`, `prompt`, `confirm`, `choiceSheet`, `menuAt`,
  `contextMenu`, `fitBar`, `beep`, `audio`, `touch`, `loadScript` and `onSettings`. For word games,
  `words` (an English word list). For games, `gameStat`, `gameMessage`, `gameSaves` (save slots),
  `guardGame`, `seeded`/`newSeed` and the challenge helpers.
- **Libraries**, listed in the manifest's `requires`: `board` (the board games' squares) and `office`
  (a document's File menu: open, save, export, unsaved changes).

[Papertop's README](https://papertop.app/README.md) describes each of these in detail.

Papertop's stylesheets are loaded in the frame, so `btn`, `input`, `sheet`, `app-toolbar` and the other
classes look the same as in the built-in apps. Start your own CSS class names with a short prefix for
your app, like `wk-` in Wiki.

## 2. app.json

```json
{
  "id": "tide-tables",
  "name": "Tide Tables",
  "version": "1.0.0",
  "papertop": "1.15",
  "description": "High and low tides for the next week at any coastal station, with a chart for each day.",
  "author": "Your Name",
  "license": "MIT",
  "icon": "waves",
  "tile": ["#C5ECF7", "#5CC8E6"],
  "width": 520, "height": 600, "minWidth": 340, "minHeight": 440,
  "keywords": "tide sea coast",
  "permissions": { "network": ["api.example.com"] },
  "store": {
    "category": "Web",
    "tags": ["reading"],
    "cover": "store/cover.webp",
    "screenshots": [{ "file": "store/1.webp", "alt": "This week's tides at Brighton, with today's chart open" }]
  },
  "scripts": ["main.js"],
  "styles": ["style.css"]
}
```

- `id`: 2 to 40 characters: lowercase letters, digits, dots and dashes. It must match the folder's
  name, and it can't be the id of an app that comes with Papertop.
- `version`: three numbers. A change to the app's files needs a higher one.
- `papertop`: the lowest Papertop version it needs (About Papertop shows yours). Older ones show
  "Needs Papertop …" in place of Install.
- `description`: 20 to 300 characters, shown in the Store.
- `license`: the code's license. Every app here is open source.
- `icon`: the name of one of Papertop's icons, like `dice-five`. `tile`: its two colours (light, dark).
- `permissions`: what it asks for: folders, other apps' data, network hosts (`"*"` for any site).
  Each one is listed with a checkbox when someone installs the app, and they can untick it. Ask only for
  what the app needs. The camera and microphone don't work in the sandbox yet (browsers refuse them to
  its frame), so don't ask for them.
- `width`, `height`, `minWidth`, `minHeight`: the window's size. `single`: one window at a time.
  `fullscreen`: `"landscape"`, `"portrait"` or `true` adds a full screen button for games.
- `scripts` and `styles`: the files to load, in order. `requires`: Papertop libraries (`board`,
  `office`).
- `opens`: file types the app opens (`{ "ext": ["board"], "priority": 8 }`). `data`: folders that hold
  the app's files besides its own data folder, like Flashcards' `~/Documents/Flashcards`.
- `store`: where the Store lists the app, and the pictures it shows. See below.
- Not allowed: `"runtime": "native"` (full access) and widgets.

Files: `.js .css .json .md .txt .svg .png .jpg .jpeg .webp .gif .mp3 .ogg .wav .m4a .woff2`, no hidden
files or links, 2 MB each and 5 MB in all. Code is loaded only from the app's own files or from jsDelivr
and cdnjs; data only from jsDelivr and the hosts in `permissions.network`.

## 3. In the Store: category, tags and pictures

- `category` (required): one of `Games`, `Work`, `Media`, `Web`, `Making`, `AI`, the same groups as the
  app pages on papertop.app. The Store has a filter for each.
- `tags` (up to 3): what kind of app it is within its category, from this list: `board`, `card`,
  `puzzle`, `word`, `arcade`, `strategy`, `sports`, `study`, `music`, `drawing`, `diagrams`, `reading`,
  `writing`. If none fits, propose a new one in your pull request (it's added in
  `tools/build-catalog.mjs`).

Pictures go in a `store/` folder in the app, listed in `app.json`'s `store`. They're shown in the Store
but not installed with the app.

- `cover` (optional): 1200 × 600, at most 300 KB. It's the picture on the app's card and at the top of
  its page. Without one, the card shows the app's tile colours and icon.
- `screenshots` (up to 5): at most 1600 px on the long side and 500 KB each. Each needs an `alt`: a
  short description of what it shows, for people who can't see it.
- WebP, PNG or JPEG. WebP keeps them small.

Show the app as it really looks, in use. Screenshots of web content (articles, station logos) should
only show what you're allowed to publish.

Changing anything in `store` (category, tags or pictures) doesn't need a new `version`: it changes the
Store's listing, not the app. Any other change to the app's files does.

## 4. Send it

1. Fork this repository and put the app in `apps/<id>/`.
2. Run the checks: `node tools/build-catalog.mjs --check` (Node 22).
3. Open a pull request and fill in the template. Leave `catalog.json` alone: it's written after the merge.

The **Check apps** workflow runs the same checks, from `main`'s copy of them. Its summary lists what the
pull request changes and what the app reaches for.

## Review

The maintainer reads every line of a new app and of every update. An app is merged when:

- it does what its description says, and nothing it doesn't;
- what it asks for matches what it does (a network host it talks to, a folder it reads);
- it runs in the sandbox without errors on the Papertop version it names;
- it's yours to publish under its license, and has no ads, tracking or anything that demeans people.

Changes to `tools/`, the workflows or the docs are reviewed on their own.

## Updates and removal

To update an app, change its files and raise `version`. [Notes on some of the apps](docs/app-notes.md)
describe their rules and file formats. Everyone who has it installed sees an Update
button in the Store. If the update asks for more than the version before, the new permissions are marked
on the update sheet.

An app can be taken out of the Store if it stops working, its author asks, or it turns out to be harmful
(see [SECURITY.md](SECURITY.md)). The Store stops offering it, but copies people already installed stay
until they remove them.

## Conduct

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
