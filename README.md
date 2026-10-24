# Papertop Store

The apps in [Papertop](https://papertop.app)'s Store. Papertop's Store app reads `catalog.json` from this
repository and installs an app only when you ask for it: its files are downloaded from
[jsDelivr](https://www.jsdelivr.com) at the commit the catalog names, and each is checked against the
SHA-256 the catalog lists, so what you install is exactly what was merged here.

Store apps run sandboxed: in a frame with no access to Papertop's storage, windows or your files beyond
their own data folder and what you allow when you install them.

## Adding an app

See [CONTRIBUTING.md](CONTRIBUTING.md): how to make an app, what goes in its `app.json`, how to send it,
and how it's reviewed. In short: put the package in `apps/<id>/`, run
`node tools/build-catalog.mjs --check`, and open a pull request.

To report an app that does something it shouldn't, see [SECURITY.md](SECURITY.md).

## License

Each app has its own license, named in its `app.json`. The apps that came with Papertop, the tools and
the docs are under the MIT license in [LICENSE](LICENSE).

## Workflows

- **Check apps** (pull requests): `tools/build-catalog.mjs --check`, run from `main`'s copy, plus a list of
  what the pull request changes. A pull request may not change `catalog.json`.
- **Catalog** (after a merge to `main` that changes `apps/` or `tools/`): `tools/build-catalog.mjs` writes
  `catalog.json` and commits it. It needs the git history: the catalog names the commit that last
  changed each app's folder.
- **Verify downloads** (weekly, and in the Catalog workflow before it commits): `tools/verify-cdn.mjs`
  downloads every file from jsDelivr as the Store does and checks it against the catalog.

The reviewer's notes (an app's network hosts and folders) are printed by the checks and, in the
workflows, in the run's summary.
