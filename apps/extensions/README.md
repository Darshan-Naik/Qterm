# Extension catalog

Every folder here is an app extension in Qterm's catalog. The app reads this
folder live from the repo's `main` branch, so once an extension is merged it
shows under **Catalog** on everyone's Extensions page, with no app release.
Nothing is installed until the user picks it.

## Adding one

1. Make a folder named after your extension's id, holding its
   `qterm-extension.json` and files. The guide is
   [`apps/desktop/internal/appext/guide.md`](../desktop/internal/appext/guide.md)
   and a starter to copy is in
   [`starter/`](../desktop/internal/appext/starter) beside it. Or ask the agent
   in Qterm for "an extension for this app". Put your name in `author`; the
   card shows it.
2. While you work, install it with **Link a folder…** on the Extensions page and
   reload it after each change.
3. Ask for only the capabilities you use. Users see them before they install.
   Add a few `screenshots` (images in your folder, listed in the manifest; the
   first is the card's cover) and a `README.md`. Both show on the Extensions
   page.
4. Open a PR.

To ship a change to an extension that is already here, bump `version` in its
manifest. Installs update themselves once it is merged. Anything new it asks for
waits for the user's approval, and users who turned auto-update off get an
**Update** button instead. The app's own version doesn't need a bump.

People run older versions of the app too, so keep to what the last release has,
or fall back when a call or field isn't there.

Keep it small: no `node_modules`, builds or symlinks (symlinks are skipped). An
extension is capped at 400 files and 40 MB.

`agent-activity`, `pull-requests`, `script-runner` and `system-usage` also ship
inside the app, for installs from before the catalog was read from GitHub. A
change to one goes in `apps/desktop/internal/appext/builtins/` as well; a test
holds the two copies to each other.
