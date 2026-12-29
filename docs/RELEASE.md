# Release Process & Manual Recovery

## How releases publish

Releases are **Linux only** for now. macOS auto-update needs a signed and notarized app, so macOS
joins once Apple Developer signing is set up (#533).

1. Bump `version` in `package.json` and date its `CHANGELOG.md` section, then merge to `main`. Check the
   draft text in [`release-notes/next.md`](./release-notes/next.md) against what was merged, rename it to
   `release-notes/v<version>.md` and start a new `next.md`.
2. Rehearse: run the **Release** workflow by hand (Actions > Release > Run workflow). It builds and
   checks the packages and never publishes. Install the uploaded artifact on a real machine, and read
   the [success measures report](./measures/README.md) in the run summary.
3. Push the tag `v<version>` on the merged commit. `.github/workflows/release.yml` then:
   - builds the `.AppImage`, the `.deb` and the `latest-linux.yml` update metadata
     (`electron-builder` runs with `--publish never`);
   - runs `scripts/check-release-files.mjs`, which fails the run if the tag and `package.json`
     versions differ or if a file named in the metadata is missing;
   - publishes a **non-draft** GitHub Release. Non-draft is required: `electron-updater`'s GitHub
     provider only discovers published releases, never drafts.
4. Put the text of `release-notes/v<version>.md` in the GitHub release.

Instead of pushing the tag by hand, the owner can create it with GitHub's "new release" page: tag
`v<version>`, target the exact merged commit, and paste the notes. The tag starts the same workflow, which
adds the files a few minutes later. Every release needs the owner's approval.

A tag with a suffix, such as `v0.4.0-rc.1`, is published as a pre-release, which installed stable
versions are not offered.

## How the app updates itself

Per Feature #229, World Pulse never shows an interactive "restart to update" prompt. Instead
(`src/main/updateManager.ts`):

- The app checks for updates on launch and every 4 hours, downloading silently in the background.
- Once downloaded, the update installs itself at the next natural opportunity: either when the user
  quits and relaunches the app, or automatically during a daily **quiet-hours window (3–5am local
  time)** if the app has been left running.
- A small passive status glyph (an `UPDATE` row in the top-left HUD panel) may show `CHECKING`,
  `DOWNLOADING`, or `READY` — it is never clickable and never demands action.
- Check/download/install outcomes, including failures, are logged to
  `<user-data>/logs/world-pulse-update.log` (via Electron's `app.getPath('logs')`). A failed check or
  download is retried on the next interval; it is never surfaced as an error dialog.

The AppImage file name has no version on purpose: the updater renames a versioned AppImage on every
update, which breaks autostart entries that point at it. `scripts/check-release-files.mjs` enforces
this.

Use the `.AppImage` for unattended displays. A `.deb` update needs administrator rights, so it can stop at
a password prompt.

## Manual recovery from a bad release

There is no automatic rollback. Installed apps never downgrade themselves, and the updater offers any
version newer than the installed one, so a reinstalled older version **will** be offered the broken
release until it is withdrawn. Work in this order:

1. **Withdraw it.** On the [Releases page](https://github.com/dadadan23/world-pulse/releases), delete
   the broken release or mark it as a pre-release. "Latest" falls back to the previous good release.
   If there is none, update checks log an error and do nothing.
2. **Fix forward.** Publish a higher version. Never reuse a version number. Running apps pick it up at
   their next check (every 4 hours) and install it on quit or during quiet hours.
3. **Repair by hand** any machine where the broken version cannot start or update. Quit World Pulse,
   then install a good version. For the AppImage, replace the file and run `chmod +x` on it. For the
   `.deb`, run `sudo dpkg -i <file>`.

An app that downloaded the broken update before step 1 can still install it on quit or during quiet
hours, so check long-running displays by hand.
