# Changelog

All notable changes to this project are documented in this file.

## [Unreleased]

### Changed

- Tighten the confirm dialog spacing.

## [0.55.13] - 2026-12-28

### Added

- The commit message box is prefilled with git's merge message (e.g. `Merge remote-tracking branch 'origin/main' into feature`) while a merge or cherry-pick is in progress, and cleared again once it ends. Manually edited messages are never overwritten.

## [0.55.12] - 2026-12-28

### Fixed

- Pull, sync and merge now always switch to the selected local branch first, including when HEAD is detached, so they no longer run against the wrong ref.
- Pushing a local branch to a differently named remote branch is now flagged as a warning that names both branches.
- Deleting an unmerged local branch without "force delete" is rejected with a clear message instead of running `git branch -d`, which git refuses.

## [0.55.11] - 2026-12-28

### Fixed

- Pinned branches, merge request sources and reviewers are now stored in the extension global storage (`pins.json`) instead of the workspace state, so they survive installing a new version and reloading the window. Existing pins are migrated automatically on first start.

## [0.55.10] - 2026-12-28

### Changed

- The merge request row actions are now three consistent icon buttons with tooltips and tighter spacing: review, copy link and open page. Review switched from a text button to an eye icon, and the icons render slightly larger.

## [0.55.9] - 2026-12-28

### Changed

- Sync counts are color coded by direction: the pullable count is green and the pushable count is blue, in both the header sync button and the current changes chip.

## [0.55.8] - 2026-12-28

### Changed

- Restored the hover-only checkout buttons in the remote and local branch lists: the relative time is hidden while hovering, and the button replaces it, turning green on its own hover.

## [0.55.7] - 2026-12-28

### Changed

- Checkout buttons in the remote and local branch lists are now always visible and use the theme green when not hovered, so they stand out without hovering. The relative time stays visible next to them.

## [0.55.6] - 2026-12-28

### Changed

- The branch selector and message filter in the commits panel are shorter and now share the merge request branch selector width.

### Fixed

- Generate commit message now works whenever there are changes, matching VS Code: it falls back to the working tree diff when nothing is staged instead of requiring staged changes.

## [0.55.5] - 2026-12-28

### Changed

- Push, sync, publish and force push now always confirm when the remote branch was rewound or rewritten, even if confirmations for other actions are turned off. The dialog explains the previous and current remote tips, how many commits were removed, and how many of them still exist locally and would be written back.

## [0.55.4] - 2026-12-28

### Changed

- Shortened the Chinese `Only my commits` / `Only mine` labels to `仅我`.

## [0.55.3] - 2026-12-28

### Added

- Reset now shows a red warning in the confirmation dialog when the branch tracks an upstream that is not the same-named branch on the same remote, because such a reset can lead to unexpected merges later.

## [0.55.2] - 2026-12-28

### Fixed

- The command log is persisted per workspace and restored after a window reload or an extension upgrade instead of starting empty. The log keeps at most 999 runs, and long command output is truncated when stored.

## [0.55.1] - 2026-12-28

### Changed

- Confirmation dialogs now appear only for actions that carry a real risk, such as a protected branch, a rewritten remote, or a destructive reset/delete. Routine actions like checkout, fast-forward merge, cherry-pick, stash apply/pop and pull or sync with uncommitted changes run immediately.

## [0.55.0] - 2026-12-28

### Fixed

- Diff editors opened from the commit history and the Current changes list now use the built-in Git extension's `git:` resources, so the cursor line shows the same blame commit information as the native Source Control diff.

## [0.54.0] - 2026-12-25

### Added

- The commit context menu now includes Reset, which opens the reset dialog with the selected commit prefilled as the target.

## [0.53.1] - 2026-12-25

### Changed

- Removed the redundant Checkout button from the Common action group, since the local and remote branch pickers already provide per-branch checkout buttons.

## [0.53.0] - 2026-12-25

### Added

- The Current changes section header now shows a compact push, pull, or sync chip with ahead/behind counts next to the title. Clicking it prepares the matching operation for the current branch, even while the section is collapsed.

## [0.52.1] - 2026-12-25

### Fixed

- Checking out a local branch no longer changes a non-empty Remote branch picker. The visible remote selection is kept, so it can be merged into the newly checked-out local branch.

## [0.52.0] - 2026-12-25

### Added

- Merged merge requests can now be expanded to inspect the files changed at merge time. GitEase locates the merge or squash commit on the target branch (fetching the target branch when needed) and reuses the commit/file list UI, including per-file diffs.

## [0.51.4] - 2026-12-25

### Fixed

- The activity bar badge now disappears when the changed-file count returns to zero, such as after discarding changes or committing. VS Code does not clear a WebviewView badge when it is set to `undefined`, so GitEase now publishes a zero-value badge that the activity bar renders as hidden.

## [0.51.3] - 2026-12-25

### Fixed

- Explorer file operations (create, delete, rename) and editor saves now update the changed-file badge directly, even while the GitEase view is hidden and without relying on the webview being active.

## [0.51.2] - 2026-12-25

### Fixed

- The activity bar changed-file badge now updates when files are restored, deleted, or modified outside the GitEase view (for example after discarding changes in VS Code's built-in Source Control). GitEase now watches the working tree and refreshes the badge with a lightweight status check while its view is hidden, then performs a full refresh when the view becomes visible again.

## [0.51.1] - 2026-12-25

### Fixed

- The activity bar changed-file badge now syncs whenever the GitEase view becomes visible and on every init/state push, so it stays aligned with the "Current Changes" count instead of showing a stale value.

## [0.51.0] - 2026-12-25

### Added

- Platform-aware list shortcuts: `Ctrl+A` on Windows/Linux or `Cmd+A` on macOS selects all files in the focused changes group, all files in the stash picker, and all stashes during batch selection. `Ctrl+C` / `Cmd+C` copies the selected file paths.

## [0.50.9] - 2026-12-25

### Added

- The GitEase activity bar icon now shows a badge with the number of changed files, matching VS Code's Source Control badge. The badge clears when there are no changes.

## [0.50.8] - 2026-12-25

### Changed

- Activity bar icon is now calibrated to the same 18×24 optical size as VS Code's built-in source control glyph, so it no longer looks smaller than the neighboring activity bar icons.

## [0.50.7] - 2026-12-25

### Changed

- Activity bar icon now fills more of the 24×24 canvas with thicker strokes and dots, matching the visual size and weight of VS Code's built-in activity bar icons.

## [0.50.6] - 2026-12-25

### Changed

- File type icons now use the same Seti icon font, color definitions and file-name/extension/language mapping as VS Code's default file icon theme, including light and dark variants. Special names such as `readme.md`, `tsconfig.json`, `.env`, `.gitignore` and Vite config files now match the Explorer.

## [0.50.5] - 2026-12-25

### Changed

- Icon: removed the dark shadow inside the glass rim that was dulling the gradient colors. Depth now comes from the branch glyph itself — nodes, trunk and curve cast layered shadows onto the tile and onto each other.

## [0.50.4] - 2026-12-25

### Added

- File-type icons now appear beside every file name across the extension: commit file lists, stash file lists, merge request preview file lists, the stash file picker and merge conflict file chips. Unknown types fall back to a generic document icon.

## [0.50.3] - 2026-12-25

### Changed

- Icon: deepened the gradient to a dark glass tile, replaced the thin rim with a thick frosted glass edge that no longer splinters at small sizes, and added layered shadows under the branch glyph and along the rim for more depth.

## [0.50.2] - 2026-12-25

### Changed

- Icon refinements: darker, richer gradient background, a single smooth glass rim without the layered edge artifacts, and the teal branch curve now matches the white trunk width.

## [0.50.1] - 2026-12-25

### Changed

- New extension icon: a vivid multicolor gradient tile with a glassy bright rim, keeping the white branch glyph and the teal branch curve.

## [0.50.0] - 2026-12-23

### Changed

- Delete branch dialog: pick Local or Remote (Local selected by default) and choose the branch from a searchable dropdown. Delete stays disabled until a branch is selected, and the current local branch is excluded from the list.
- Renamed the extension package from `git-branch-map` to `gitease`. The VSIX is now `gitease-<version>.vsix` and the extension ID is `gzx-miller.gitease`.

## [0.49.2] - 2026-12-23

### Fixed

- The commit filter area (branch picker, Only my commits, message search) and the merge request filter toolbar now stay pinned while their lists scroll, instead of scrolling away with the list.

## [0.49.1] - 2026-12-23

### Added

- File rows under Working tree changes now show a file-type icon (TypeScript, JavaScript, JSON, Markdown, styles, images, lockfiles, scripts and more), with a generic document icon for unknown types.

## [0.49.0] - 2026-12-23

### Added

- Reflog entries now have a right-click menu with Create branch, Reset to here…, Cherry-pick, Copy hash and Copy selector.

### Changed

- Renamed the "Merge request list" section to "Merge request records". Each row now shows the title on the first line and the state, source → target and Review/Open actions on the second line, with the branch text truncating before the actions.

## [0.48.1] - 2026-12-23

### Changed

- Failure banner and notification toast now use a vertical layout: a title clamped to two lines with a full-title tooltip, a vertically scrollable description area, and compact action buttons below the text. Long errors no longer squeeze the message into a narrow column, and merge request actions use the short "Open" label.

## [0.48.0] - 2026-12-23

### Changed

- The progress bar under the Branches header is now shared by every branch operation: create, checkout, pull, push, sync, merge, reset, delete, rename, force push and publish. It appears from preparation through completion instead of only for checkout.

## [0.47.5] - 2026-12-23

### Changed

- Radio and checkbox controls now use a dedicated high-contrast border (theme-aware, 1.5px), a filled background and legible disabled states; option labels use the normal foreground colour. Target mode pills share the same stronger border.

## [0.47.4] - 2026-12-23

### Changed

- Removed the hover detail card from merge request list rows; row content, expand, review and open actions are unchanged.

## [0.47.3] - 2026-12-23

### Changed

- All checkbox and radio controls across the webview are now 14px with a visible background and border, stronger hover feedback and clearer checked marks, so they no longer blend into the panel background.
- Inactive Reference / Tag / HEAD~N / reflog pills in the target picker now use a filled background and stronger border.

## [0.47.2] - 2026-12-23

### Changed

- Checking out a remote branch now creates the local tracking branch and switches to it directly instead of opening the Create branch dialog. When a same-named local branch already exists, that branch is checked out as before.

## [0.47.1] - 2026-12-23

### Changed

- The checkout progress bar now sits directly under the Branches header at full width instead of inside the branch picker.
- Removed the hover detail card from rows in Current changes, and enlarged the file, chevron and group-action icons for readability.

## [0.47.0] - 2026-12-23

### Added

- Checking out a local branch now shows an indeterminate progress bar and an inline spinner in the branch picker until the operation finishes.

### Changed

- The Current changes list now follows VS Code Source Control styling: a file icon per row, colour-coded status letters on the right, dimmed directories, hover-only row actions, and stage-all / unstage-all actions on group headers.

## [0.46.1] - 2026-12-23

### Changed

- The reset confirmation now warns when the chosen target is not the upstream of the current branch (including branches without an upstream), so resetting to an unrelated ref cannot silently rewrite history.

## [0.46.0] - 2026-12-23

### Added

- Commit history: right-click a commit to **Revert** it, or right-click a file inside an expanded commit to revert only that file's changes. Both actions ask for confirmation and explain what will happen; merge commits and the initial commit are handled explicitly.
- Commit history: filter commits by a message keyword. Filtering runs against the full branch history with paging, not just the loaded page.
- Current changes: header buttons for **Stage all** and **Discard all**. Discarding everything requires a confirmation, resets tracked files and removes untracked files.
- Current changes: right-click an untracked file to **Ignore this file** or **Ignore this directory**, which appends the rule to `.gitignore`.

## [0.45.5] - 2026-12-23

### Changed

- The merge request review dialog now labels its two options with the full sentences "Delete source branch when merge request is accepted." and "Squash commits when merge request is accepted.", localised in English and Simplified Chinese.

### Fixed

- After a successful local branch checkout, the previously selected branch is no longer left highlighted; the selection is cleared once the checkout finishes.

## [0.45.4] - 2026-12-23

### Changed

- Moved the branch sync button from the Branches section header into the app header actions, between refresh and settings.

## [0.45.3] - 2026-12-22

### Changed

- Added **Gzx Miller** as the project author in the extension metadata, license and README.

## [0.45.2] - 2026-12-22

### Changed

- When a merge, rebase, cherry-pick, pull or stash operation stops on conflicts, GitEase no longer shows the conflict banner, error toast or failure banner. It expands **Current changes** instead, where the conflicted files and resolution controls are visible. Abort remains available in the command log.

## [0.45.1] - 2026-12-22

### Changed

- New GitEase icon: a rounded indigo tile with a white branch glyph and an emerald branch curve, plus a matching monochrome activity bar icon.

## [0.45.0] - 2026-12-21

### Changed

- Renamed the product to **GitEase**, updating the display name, command categories, settings/view titles, status bar label, output channel and README.
- Added repository metadata pointing to https://github.com/gzx-miller/GitEase, so `vsce package` no longer needs `--allow-missing-repository`.
- Confirmed the localisation scope: English and Simplified Chinese only, covering the extension UI, webview and settings descriptions.

## [0.44.1] - 2026-12-18

### Fixed

- Push and Sync no longer escalate to the destructive "restore removed commits" acknowledgement merely because the local branch has unpushed commits after a remote rewind. The guard now verifies that HEAD actually contains commits that were removed on the remote, so unrelated local work (for example a merge of another branch) no longer triggers it.

## [0.44.0] - 2026-12-18

### Added

- The current-changes row context menu now offers Stash, which opens the stash dialog with the affected file(s) checked.
- The stash dialog now lists the changed files with checkboxes and a Select all / Deselect all toggle, so only checked files are stashed. Untracked files are included automatically when a checked file is untracked.

## [0.43.1] - 2026-12-18

### Changed

- The stash multi-select toolbar is simpler: Select all / Deselect all share one toggle button, and Delete selected is now a trash icon button with a hover tooltip.

## [0.43.0] - 2026-12-18

### Added

- The stash right-click menu now offers Multi-select, which enters multi-select mode with the clicked stash checked.

### Fixed

- Stash marquee selection is much easier to trigger: dragging can start anywhere in the stashes section, including empty space, rows are highlighted live while dragging, and any partial intersection with a row selects it. Stash hover details no longer intercept pointer events and block the drag.

## [0.42.0] - 2026-12-18

### Fixed

- Every select popover now closes when the webview loses focus, for example after clicking the VS Code editor, a VS Code menu or terminal, or another application. This covers the branch pickers, the filter/select dropdowns, the member suggestions in the merge request dialog, and the list context menus.

## [0.41.0] - 2026-12-18

### Changed

- The local stashes list now enters multi-select mode only after a mouse marquee (drag) selection across the rows; checkboxes stay hidden otherwise. In multi-select mode clicking a row toggles its checkbox, and with nothing selected the primary action becomes Cancel, which leaves multi-select mode. Esc also exits.

## [0.40.1] - 2026-12-18

### Fixed

- Staging a conflicted file only asks for confirmation while the working-tree file still contains conflict markers. After the conflict is resolved and saved, staging proceeds directly, matching VS Code's source control behavior.

## [0.40.0] - 2026-12-18

### Added

- Staging an unresolved conflicted file in the current changes list now asks for confirmation before marking it as resolved.
- When a conflict involves a deletion (deleted by us, deleted by them), staging asks whether to keep the file (stage the current content as resolved) or delete it (`git rm`).

### Changed

- Deleted files in the current changes list now render their name and directory with a strikethrough.

## [0.39.0] - 2026-12-18

### Added

- The local stashes list now supports multi-select: each stash row has a checkbox, and a toolbar appears with the selected count, Select all, Clear selection and Delete selected. Deleting several stashes opens a single confirmation and drops them from the highest index down so the remaining references stay valid.

## [0.38.1] - 2026-12-18

### Changed

- Removed the temporary in-sidebar settings dialog; the gear button opens VS Code's native settings again. Both branch lists remain unified as array settings.

## [0.38.0] - 2026-12-18

### Added

- The gear button now opens an in-sidebar settings dialog for watched and protected branches. Each list renders as tags with a hover-only X and an inline + button; adding uses a branch-name input with suggestions. Changes are written back to VS Code settings, and "More settings" opens the native settings page.

## [0.37.4] - 2026-12-18

### Changed

- `gitBranchMap.watchBranches` is now a string array like `protectedBranches` (`["master", "main", "release"]` by default), so both branch settings use the same input style. Existing semicolon-separated string values are still accepted and normalized.

## [0.37.3] - 2026-12-18

### Changed

- Clarified the `gitBranchMap.watchBranches` setting description so searching for watched/followed branches finds it, and documented both effects: pinning to the top of every branch picker and marking remote sync state in commit hover details.

## [0.37.2] - 2026-12-18

### Changed

- Removed the hover detail card from local and remote branch picker rows; the hover state now only reveals the Checkout button.

## [0.37.1] - 2026-12-18

### Added

- Remote branch picker rows now show a Checkout button on hover in place of the relative time. It checks out the matching local branch when one exists, otherwise opens the create-branch dialog prefilled with the local name and the remote branch as the start point.

## [0.37.0] - 2026-12-18

### Added

- New `gitBranchMap.watchBranches` setting (`master;main;release` by default) using a semicolon-separated string. Configured branches are pinned to the top of every branch selector, and the first two that exist in the repository (excluding the current branch) drive the commit hover containment tags.

### Changed

- Removed the commit panel's watch-branch selector and the "View branch" label; the branch filter now occupies the header on its own.

## [0.36.0] - 2026-12-18

### Added

- Local branch picker rows now show a Checkout button at the right edge on hover, replacing the relative time; clicking it starts checking out that branch directly.

## [0.35.4] - 2026-12-18

### Fixed

- The command preview in dialogs now has a fixed 54px scrollable area, so switching target modes (long branch reference vs. HEAD~N/HEAD@{M}) no longer changes the dialog height.

## [0.35.3] - 2026-12-18

### Fixed

- Switching between any of the four target modes (reference, tag, HEAD~N, HEAD@{M}) no longer changes the dialog height: all controls now share one fixed 28px control row, regardless of the intrinsic height of the input, select, or number field.

## [0.35.2] - 2026-12-18

### Fixed

- The reset and create-branch dialogs keep an identical height when switching between tag, HEAD~N, and HEAD@{M} modes, and while commit info loads: the preview is locked to a 50px two-row box with fixed 16px line heights, and all target controls are exactly 28px.

## [0.35.1] - 2026-12-18

### Changed

- Dialogs now share a clear typography hierarchy: dialog title, semibold muted section labels, regular content, and smaller hints, with consistent spacing and action-bar separation.
- The reset and create-branch dialogs keep a stable height: the target preview is always reserved (loading, resolved, empty, and error states share one two-line layout), mode controls all use the same 28px height, tag mode always renders a full-width select, and long commit subjects are truncated to one line.

## [0.35.0] - 2026-12-18

### Changed

- The reset and create-branch dialogs now pick the target mode with radio options: reference, tag, HEAD~N, or HEAD@{M}; tag mode shows a selectable tag list.
- Every selected target is resolved before confirmation, showing the commit hash, author, time, and subject; unresolvable revisions block submission.

## [0.34.0] - 2026-12-17

### Added

- A Reflog section listing the latest HEAD reflog entries, with hover details; selecting an entry offers "Create branch" and "Reset".
- The reset and create-branch dialogs accept any revision as the target: tag, hash, HEAD~N, or HEAD@{N}, with quick controls for HEAD, commits back, reflog step, and a tag picker.

## [0.33.2] - 2026-12-17

### Changed

- The commit panel's two branch selectors now share one aligned label column with labels on the left ("View branch" and "Watched branches"), and both boxes have the same width.

## [0.33.1] - 2026-12-17

### Changed

- Stash hover cards show the cleaned stash message instead of the raw "WIP on <branch>: …" subject, so the base branch is no longer repeated on two lines; the raw subject is kept as a tooltip.

## [0.33.0] - 2026-12-17

### Added

- A watched-branches multi-select in the commit panel: search remote branches, pin them, and watch up to two at a time.
- Commit hover cards show up to three containment tags: the checked-out branch plus the watched branches, each marked contained (✓) or not (✗).

## [0.32.0] - 2026-12-17

### Added

- Hover detail cards for branch picker rows (kind, full name, subject, hash, upstream, ahead/behind, rewind warning, relative and absolute date).
- Hover detail cards for stashes (ref, message, hash, base branch, file stats, relative and absolute date).
- Hover detail cards for changed files (status, group, untracked/conflict state, full path, rename source, index/work tree status).
- Hover detail cards for merge requests (state, id, title, source → target, author, reviewers, relative and absolute update time).

### Changed

- All hover cards share one implementation: 250ms delay, dismissal on scroll, and the same placement around the hovered row.

## [0.31.2] - 2026-12-17

### Fixed

- Commit hover card placed above the row now sits 6px from it instead of using an estimated height, removing the extra ~100px gap.

## [0.31.1] - 2026-12-17

### Removed

- The "Accept current remote state" button. Remote rewind/rewrite detection is unchanged; warnings clear automatically once the remote recovers.

## [0.31.0] - 2026-12-17

### Added

- Context menus (current changes, commits, stashes) support keyboard navigation: Up/Down and Home/End move the highlighted item, Enter activates it, Escape closes and restores focus.

## [0.30.1] - 2026-12-17

### Changed

- The commit hover card is right-aligned and placed below/above the hovered row when there is no space on the right, so it no longer covers the current item.
- Added color accents: author and hash in commit rows, insertions/deletions and hash in the hover card, exit codes in the command log, ahead/behind counts, sync counts, and run statuses.

## [0.30.0] - 2026-12-17

### Added

- Hovering a commit row shows a detail card with author, relative and absolute time, subject, changed files/insertions/deletions, pointing branches and tags, and the short hash with a copy button.

## [0.29.2] - 2026-12-17

### Changed

- Text sizes and icons are larger, matching the Source Control view: list text uses the 13px default, secondary text 11-12px, and icons are 16px.

## [0.29.1] - 2026-12-17

### Fixed

- The merge request open-in-browser button no longer leaves a large gap when the row wraps.
- Selecting the current branch or its upstream no longer shows a removable selection chip; the default selection is used instead.

## [0.29.0] - 2026-12-16

### Added

- Every merge request row has an open-in-browser icon button.

### Changed

- At most two sections stay expanded; opening a third section collapses the earliest opened one.

## [0.28.0] - 2026-12-10

### Added

- The commit message input supports Up/Down to cycle through recent commit subjects; Down restores the draft after browsing history.

### Changed

- The first two sections (Branches and Changes) are expanded by default.

## [0.27.3] - 2026-12-09

### Fixed

- Resizing a section now only redistributes height with its adjacent sections; unrelated sections keep their heights (the first section is also height-tracked as a resize neighbour).
- Growing a section can continue past its neighbour's minimum by reclaiming space from further sections above or from free space, so a section can still be enlarged after shrinking another one.

## [0.27.2] - 2026-12-09

### Fixed

- Checkboxes and radio buttons use the themed transparent style everywhere, removing the high-contrast native controls in dark dialogs (including the "I understand" risk acknowledgement).

## [0.27.1] - 2026-12-09

### Changed

- Clicking a merged merge request opens its page in the browser.

## [0.27.0] - 2026-12-08

### Added

- Commit list rows are selectable (click, context menu or keyboard) with a highlighted state.
- Commit rows support the shared keyboard shortcuts: Enter toggles files, Left collapses, Right expands; Up/Down moves through commit rows and their expanded file rows without skipping them.

## [0.26.1] - 2026-12-08

### Changed

- Command log rows use the full width: the copy button sits at the right of the command line, and duration/exit code appear on the following line.

## [0.26.0] - 2026-12-08

### Added

- Command log runs support keyboard navigation: Up/Down moves the selection between runs, Left/Right collapses or expands the selected run (Enter still toggles).

## [0.25.3] - 2026-12-08

### Changed

- Text in non-editable interface elements is no longer selectable with the mouse; inputs, text areas and editable fields keep normal text selection.

## [0.25.2] - 2026-12-08

### Fixed

- Up/Down navigation in the stash list no longer skips expanded child files; focus moves through stash rows and their file rows in order.

## [0.25.1] - 2026-12-08

### Changed

- The first section no longer shows a resize handle; it can still act as the adjacent section when resizing the divider below it.

## [0.25.0] - 2026-12-08

### Added

- Stash file lists show colored addition/deletion counts per file, and the stash row summary uses colored +/− values.
- The "Current changes" section refreshes when it gains focus.

### Changed

- Resizing a section only changes that section and the adjacent one; other open sections keep their heights.
- Resized sections cannot shrink below 5.5 rows of content.
- The undo-last-commit button uses a distinct back-arrow icon instead of the refresh-like reset icon.

## [0.24.0] - 2026-12-07

### Added

- The "Current changes" header has an "Undo last commit" button that soft-resets the last commit so its changes return to the current changes.

### Fixed

- Native cut/copy/paste context menus no longer appear on merge request rows and other non-editable areas; areas without relevant actions show no context menu.

## [0.23.1] - 2026-12-07

### Changed

- Commit list rows no longer have an outer frame or divider lines; spacing and rounded hover now match the other list items.

## [0.23.0] - 2026-12-07

### Changed

- Stash rows toggle file expansion with Enter, collapse with Left and expand with Right; selecting an already-selected stash no longer clears the selection.
- Added Left/Right expand-collapse shortcuts to commit rows, merge request rows, change groups, section headers and merge commit lists, matching Enter's toggle behavior.

## [0.22.1] - 2026-12-07

### Fixed

- Removed the extra native focus outline shown on keyboard-selected list rows; keyboard focus now uses the theme accent instead of the high-contrast default ring.

## [0.22.0] - 2026-12-07

### Changed

- Merged merge requests no longer show an expand control or an expandable commit/file list.

### Fixed

- The "Only mine" checkboxes use a theme-matched transparent background instead of the high-contrast native control.

## [0.21.1] - 2026-12-07

### Fixed

- "Only mine" stays on the same line as the branch selector at narrow widths; both shrink instead of wrapping.

## [0.21.0] - 2026-12-07

### Fixed

- File rows in Current Changes support Up/Down navigation; the corresponding diff opens without moving focus away from the list.
- Stash rows support Up/Down to move the selection.

## [0.20.0] - 2026-12-07

### Added

- Open sections can be resized by dragging their top edge; the edge shows a resize cursor and an accent line on hover.

## [0.19.0] - 2026-12-07

### Changed

- Commit actions are available from the row context menu: Cherry-pick, Create tag, Copy hash and Copy message. The commit action bar and the commit list scroll cap were removed; tag actions still appear when a tag is selected.

## [0.18.1] - 2026-12-07

### Fixed

- The disabled Commit button now shows a hover tooltip explaining that changes must be staged or a commit message entered.

## [0.18.0] - 2026-12-07

### Changed

- Stash actions are available only from the row context menu; the persistent stash action bar and the stash list scroll cap were removed.

## [0.17.0] - 2026-12-07

### Added

- Changed-file rows now have a Source Control-style context menu: Open Changes, Open File, Stage/Unstage, Discard, Copy Path and Copy Relative Path. Actions apply to the current multi-selection.

## [0.16.0] - 2026-12-07

### Added

- A Generate Commit Message button in the Changes view. It uses the VS Code Language Model API when a model is available and falls back to a message derived from the staged files.

### Changed

- Working tree files are grouped into collapsible Staged Changes and Changes groups, with untracked files listed under Changes.

## [0.15.0] - 2026-12-07

### Added

- Changes rows support Shift-click multi-selection; Open, Stage/Unstage and Discard apply to all selected files.
- Each changed file now has an Open File inline action.

### Changed

- Changes row actions and selection highlight follow the Source Control view style.

## [0.14.0] - 2026-12-07

### Added

- Local stash rows now have a context menu with Apply, Pop and Delete, matching the stash action buttons. The previous unrelated webview menu no longer appears.

## [0.13.2] - 2026-12-07

### Fixed

- Saving a file in the editor now refreshes the working tree state, so the Changes section updates without a manual refresh. Follows the auto refresh setting.

## [0.13.1] - 2026-12-07

### Fixed

- The local stash list now has its own max height and vertical scroll, so long lists no longer push the stash action buttons out of view.

## [0.13.0] - 2026-12-07

### Added

- The Changes section refreshes when expanded and has its own Refresh button.

### Changed

- Clicking a changed file opens a syntax-highlighted diff: HEAD vs index for staged changes, index vs working tree for unstaged and untracked files.

## [0.12.1] - 2026-12-07

### Changed

- The merge request source branch selector and the commit branch selector now share the same width, with consistent spacing before their "Only mine" options.

## [0.12.0] - 2026-12-07

### Added

- Local stashes can be expanded to show their changed files, matching the commit list. Clicking a file opens a syntax-highlighted diff against the stash base.

## [0.11.0] - 2026-12-07

### Added

- Merge request approval dialog, opened from each open merge request. It offers Approve and Merge actions, with optional "Delete source branch" and "Squash commits" for the merge.

### Changed

- The per-item "View" button was removed; the "Approve" button became "Review", which opens the approval dialog.

## [0.10.0] - 2026-12-07

### Added

- Merge request list loads incrementally: 50 requests initially, with a "Load more" button for another 50. Counts and filters reflect the loaded subset.
- Source branches in the merge request filter can be pinned from a hover pin icon, matching the branch picker. Pins are persisted per repository.

### Changed

- The source branch filter is narrower and no longer shows a separate "Source branch" label; "Only mine" now sits beside it.
- The source branch filter no longer saves tags; the pin replaces the tag mechanism.
- The commit history branch selector is now a filterable combobox that matches the source branch picker.

### Fixed

- The collapse button of the source branch picker now closes the dropdown.

## [0.9.3] - 2026-12-07

### Removed

- Removed the non-functional per-commit checkbox from the commit list. It only toggled an unused commit selection that disabled the action buttons; clicking a commit row no longer changes the selection either.

## [0.9.2] - 2026-12-07

### Changed

- Extracted the shared commit/file diff list used by the merge request dialog and the merge request list into a reusable `CommitDiffList` component.
- Extracted popover positioning into a reusable `useAnchoredPopover` hook used by the branch and source-branch pickers.
- Removed the duplicated merge preview expansion state from the application store.

## [0.9.1] - 2026-12-07

### Fixed

- Commit file diffs opened from the commit list now explicitly set the document language from installed language extensions, so code files are syntax-highlighted like the built-in Source Control view.

## [0.9.0] - 2026-12-07

### Added

- Merge request list supports "Only mine", matching MRs authored by or requesting review from the current user.
- Each merge request has Approve and View actions.
- Each merge request can expand to show its pending commits and changed files, with clickable file diffs.

### Changed

- Renamed the section to "Merge request list".
- The source branch filter is now an editable combobox with a clear button.
- The merge request list is cached: collapsing and expanding no longer reloads it, cached items stay visible during refresh, and GitLab pages are fetched in parallel.

### Fixed

- GitLab's `opened` state is normalized so it appears under the Open filter and can be approved.

## [0.8.6] - 2026-12-07

### Changed

- The "Commits to merge" section now appears after the assignee and reviewer fields and is expanded by default.
- The commit list has its own maximum height and scrollbar, and the dialog action buttons stay visible while scrolling.

## [0.8.5] - 2026-12-07

### Fixed

- Commit times in the merge preview no longer appear decades in the future (seconds/milliseconds mismatch).
- Diffs opened from commit file lists keep the file extension, so VS Code applies syntax highlighting like the built-in Source Control view.

### Changed

- Commit rows in the merge preview use two lines for a less crowded layout.
- The merge preview is now a two-level expander: a commit-list row expands the commits, and each commit expands its files. The separate details button is removed.

## [0.8.4] - 2026-12-07

### Changed

- Merge request dialog header now shows "Commits to merge" with commit and file counts, and the toggle reads "View details" / "Hide details".
- Assignee and reviewer fields share one row at much narrower widths.
- Increased spacing above dialog action buttons for all dialogs.

## [0.8.3] - 2026-12-07

### Changed

- Merge request dialog: the change preview is collapsed by default with a View/Hide toggle.
- The conflict badge is only shown when conflicts are actually detected.
- The description field matches the title field height until focused.
- Assignee and reviewer fields share one responsive row.
- Removed the CLI hint sentence and increased the dialog's maximum height.

## [0.8.2] - 2026-12-07

### Changed

- Renamed the "Publish branch" action to "Publish".

## [0.8.1] - 2026-12-07

### Changed

- The current branch and its upstream are no longer pre-filled as clearable selections. They are shown as non-clearable "Current" / "Upstream" defaults while still driving action availability and execution targets.

## [0.8.0] - 2026-12-07

### Added

- New "Publish branch" action: pushes a local branch to the remote as a new branch and sets its upstream, even when the local branch currently tracks an unrelated remote branch (for example a branch created from `origin/main`).

### Changed

- When one side of the branch selection is empty, the current branch and its upstream shown in the pickers are now treated as the effective selection. Action buttons therefore stay enabled consistently with what is displayed instead of requiring an explicit pick.

## [0.7.1] - 2026-12-07

### Fixed

- Assignee and reviewer pickers in the merge request dialog now close when clicking anywhere outside them, including elsewhere inside the dialog. Outside-click handling was reviewed and hardened for all selection popovers.
- Member matches are now ranked to the top instead of hiding non-matching members, so selecting one member no longer requires clearing the input before selecting another.
- Added a clear button to the member input.
- Member pin icons are larger and only appear on hover unless pinned; the option hover/selected highlight is more visible.

## [0.7.0] - 2026-12-07

### Added

- The merge request dialog now previews the merge: it lists the commits that will be merged, per-commit file changes with addition/deletion counts and change type, and predicts whether conflicts will occur (including conflicted file names).
- Clicking a changed file in the preview opens a native VS Code diff for that commit, including renames, additions and deletions.

## [0.6.9] - 2026-12-04

### Fixed

- The preflight fetch now retries automatically when another Git process briefly holds a ref lock (for example VS Code's built-in auto fetch), instead of reporting a transient "cannot lock ref" failure.
- Ref lock conflicts now show an actionable hint if they persist.

## [0.6.8] - 2026-12-04

### Added

- Remote and local branch picker entries reveal a pin button on hover. Pinned branches stay at the top of the list and are remembered per repository.

## [0.6.7] - 2026-12-04

### Fixed

- The local and remote branch pickers now start with the current branch and its upstream as real selections, so branch actions are enabled immediately without re-selecting them.
- Default selections continue to follow the checked-out branch until the user manually picks a different branch.

## [0.6.6] - 2026-12-04

### Added

- Commit history rows can expand to list the files changed by that commit.
- Clicking a changed file opens a native VS Code diff for that commit, including added, deleted and renamed files.

### Changed

- The sync button now uses two curved arrows wrapping around each other.

## [0.6.5] - 2026-12-04

### Added

- The merge request source branch filter is now a searchable floating picker.
- Typed filter terms can be saved as reusable tags. Tags are stored per repository and can be applied next time without retyping.

## [0.6.4] - 2026-12-04

### Changed

- Remote and local branch pickers now open as floating popovers anchored to their trigger. Expanding a picker no longer moves the page layout or gets clipped by section scrolling, and the popover repositions on scroll/resize and flips above when space is limited.

## [0.6.3] - 2026-12-04

### Changed

- The sidebar no longer scrolls as a whole. Each expanded section now owns its vertical scroll area, so section headers stay fixed and only open content scrolls.

## [0.6.2] - 2026-12-04

### Fixed

- **Merge** now shows one branch arrow joining another branch arrow.
- **Reset** and **Refresh** use a 270° arc with a visible gap instead of an almost full circle.
- **Settings** now uses a proper gear icon instead of a sun-like glyph.

## [0.6.1] - 2026-12-04

### Fixed

- Correctly size the unified SVG icons in inline stash, commit and tag actions.

## [0.6.0] - 2026-12-04

### Added

- Filter merge requests by source branch. The current branch is selected by default, and an **All source branches** option shows the full list.

### Changed

- The **Merge requests** section no longer shows a `0` badge before its first load.
- The merge request refresh action is hidden while the section is collapsed.
- Action, header, close, copy, stage/unstage, discard and refresh icons now share the same stroke SVG style and size.

## [0.5.1] - 2026-12-04

### Added

- Accordion headers are now clickable across the full row and highlight on hover, matching the built-in Source Control section behavior.
- Branch pickers support `Escape` to close, `ArrowDown` / `ArrowUp` to open, and automatically focus the filter when a long branch list opens.

### Performance

- Skip redundant selection and action-state analysis when a rescan does not change branches, changes, stashes, tags or config.
- Keep branch comparison results across rescans and cache the Git version instead of running `git --version` on every scan.
- Stop recreating Git directory watchers after every rescan; watchers are recreated only when missing.

## [0.5.0] - 2026-12-04

### Added

- A URI handler at `vscode://git-branch-map.git-branch-map/restart-extensions` that restarts the extension host. The packaging workflow can open it after a CLI install so a new build takes effect without manually reloading the window.

## [0.4.9] - 2026-12-04

### Changed

- Stash item first line is now left-aligned: the message and the **Based on** label sit next to each other with an 8 px gap instead of being pushed to opposite sides.

## [0.4.8] - 2026-12-04

### Changed

- Tightened the gap between the **Branches** title and the current branch / upstream row by removing the header row's fixed height and top padding.

## [0.4.7] - 2026-12-04

### Fixed

- Removed the divider line below the current branch / upstream row.
- Removed VS Code's default webview side padding so section headers span the full sidebar width like the built-in **Source Control** view; section content keeps a compact 8 px inset.

## [0.4.6] - 2026-12-04

### Changed

- The current branch / upstream pills and the refresh and settings buttons moved from the top of the sidebar into the first row of the **Branches** section.
- The **Sync** button now sits next to the **Branches** title instead of at the far right.

## [0.4.5] - 2026-12-04

### Removed

- The standalone **Fetch latest** button in the header. Pull, push and sync still fetch automatically as part of their preflight checks.

## [0.4.4] - 2026-12-04

### Changed

- Stash rows now place the base branch on the first line next to the stash message, and move the file/line stats to the left of the second line with the relative time on the right.

## [0.4.3] - 2026-12-04

### Changed

- The **Merge requests** panel now lists every merge request in the project, across all authors and states (open, merged and closed), instead of only the requests authored by you.
- The panel adds **Open / Merged / Closed / All** filters with live counts, mirroring the provider's merge request page. Lists are fetched up to 500 entries.

## [0.4.2] - 2026-12-04

### Changed

- The **Merge request** dialog now stacks **Assignee** and **Reviewer** on separate rows.
- Both fields accept free text and offer a dropdown of the current project's members. Members can be pinned to the top of the dropdown, and pins are remembered per repository.

## [0.4.1] - 2026-12-04

### Changed

- The sync action moved from the **Common** action group to a compact button in the **Branches** header, matching VS Code's Source Control view. It shows the incoming (`↓`) and outgoing (`↑`) commit counts and is only visible when the current branch differs from its upstream.
- The header no longer duplicates the ahead/behind counts.

## [0.4.0] - 2026-12-04

### Added

- A persistent **failure banner** under the header after any failed Git operation. It names the failed action, shows an actionable reason, the exact failing command and the raw output on demand, and links to the command log. It stays until dismissed, so a failure is never hidden only in the log.
- Failed operations now also raise a native VS Code error notification with a **View log** button.
- Common Git failures are translated into actionable guidance: local changes that would be overwritten, conflicts, kept stash entries, empty commits, rejected pushes, missing upstreams, authentication failures, unmerged branch deletes and failed fast-forwards.

### Fixed

- A failed preflight fetch no longer disappears silently; it is reported as a warning.
- A failed `git stash drop` after popping a stash is now reported instead of being ignored.
- Creating a stash when Git reports no local changes shows a warning instead of **Stash created**.

## [0.3.1] - 2026-12-04

### Removed

- The **Rebase** branch action. A rebase started elsewhere is still detected, and the conflict banner can abort it.
- The **Set upstream** branch action. Push still creates the upstream when pushing a branch that does not have one yet.

## [0.3.0] - 2026-12-02

### Added

- **Merge request** action in the branch action bar. The dialog shows the source → target branch and lets you fill in a title, description, assignee and reviewer.
- **Merge requests** accordion listing the merge requests you authored, with state badges (open, merged, closed, draft) and branch pairs. Click a row to open it in the browser.
- Merge requests are created with GitHub CLI (`gh`) or GitLab CLI (`glab`) when available, including the assignee and reviewer, so the toast links to the real merge request. Without the CLI, or when it fails, the extension offers a prefilled web page to finish creating the request instead; Bitbucket only supports the web page.
- After a merge request is created, the panel opens and refreshes automatically.

## [0.2.13] - 2026-12-02

### Fixed

- The current branch and upstream pills in the header now size to their content instead of stretching across the header.
- The current branch pill tooltip now reads **Current**.
- The header shows outgoing/incoming commit counts (`↑2 ↓1`) when the checked-out branch is ahead or behind its upstream, matching the Source Control view.
- Merge-conflicted files now appear once under **Merge Changes** with a `!` badge instead of appearing twice under staged and working tree changes.
- Popping a stash now removes the entry after a successful, conflict-free pop even if Git kept it behind.
- The fetch button tooltip now says it fetches from the remote; it never updated the extension itself.

### Changed

- Removed the `gitBranchMap.defaultResetMode` setting. The reset dialog is now the only place to choose soft, mixed or hard (mixed is preselected).

## [0.2.12] - 2026-12-02

### Fixed

- **Set upstream** is no longer stuck as disabled after switching the remote branch. Changing one branch picker now keeps the other side of the default current/upstream pair, so the action is enabled whenever a local branch and a different remote branch are selected.
- Action buttons no longer show hover tooltips or hover popovers. The target, warnings, affected commits and exact commands are shown in the action dialog instead.

## [0.2.11] - 2026-12-02

### Fixed

- Delete branch is now enabled for the default current/upstream selection: the dialog offers the remote branch while the current local branch stays disabled.
- Rename no longer gets stuck on "Preparing…" after the server rejects the name (for example when the branch already exists). The error is shown, the dialog stays open, and the rename can be retried with a new name. Duplicate local names are also rejected before submitting.
- The Checkout action uses a clearer arrow-into-branch icon instead of the two-way arrow.
- **Accept current remote state** now asks for confirmation and explains that it only records the current remote history as the new baseline; nothing is fetched, pushed or deleted. Its tooltip explains when to use it.

### Added

- Result toasts now include a **View log** button that opens the Command log section and scrolls to it.

## [0.2.10] - 2026-12-02

### Fixed

- The delete-branch action now uses a trash icon.
- Cancel and confirm buttons have the same size in every dialog.
- Submitting an input dialog (create, rename, reset, tag, upstream) no longer opens a second confirmation for non-destructive actions.
- Deleting a branch now asks whether to delete the local or the remote branch, with no preselected target; deleting the current local branch is disabled.

## [0.2.9] - 2026-12-02

### Fixed

- The dashed connector now meets each branch box at its vertical center and joins the arrow button at its top and bottom center points.
- Push and force push are only enabled when the arrow points local → remote; pull is only enabled for remote → local.
- Reset is only enabled when the selected local branch is the current branch and the selected remote branch is its upstream, preventing accidental resets of other branches.

## [0.2.8] - 2026-12-02

### Fixed

- Branch pickers close when you click anywhere outside them.
- **Set upstream** and **Create tag** now use proper SVG icons instead of ambiguous text glyphs.
- Action dialogs now show the target and the exact Git command. Rename shows the old → new name and updates while typing; delete reflects the force-delete checkbox; reset reflects the selected reset mode.
- Confirmation dialogs no longer repeat the same text in the title and the summary.
- The **Don't show this confirmation again** checkbox now sits in the same row as **Cancel** and **Confirm**.
- Stash and commit actions again operate on the selected stash or commit instead of switching to the branch selection.

## [0.2.7] - 2026-12-02

### Fixed

- Commit action labels stay short and stable when commits are selected; cherry-pick and create-tag now use clearer icons.
- Changing the branch in the commit list clears the selected commits or tag.
- The commit context menu now offers only **Copy hash** and **Copy message** instead of the generic cut/copy/paste menu.

## [0.2.6] - 2026-12-02

### Changed

- **Stash current changes** is disabled when the working tree has no changes.
- Clicking an already selected stash deselects it.
- The commit list loads more automatically when you scroll to the bottom; the **Load more** button was removed.
- The commit counter shows only the loaded/total numbers, for example `100/240`.
- Branch actions stay visible when you select a stash, commit or tag, so the page no longer changes shape.

## [0.2.5] - 2026-12-02

### Added

- The current branch and its upstream are now the default selection, so branch actions are available as soon as the sidebar opens. The pickers label these defaults with **Current** and **Upstream** pills.
- The header always shows the current branch and its upstream; the project name was removed from the header.

### Changed

- The direction toggle is now a square rounded button to the right of the pickers, connected to both boxes with dashed guide lines and a wider left margin.

### Performance

- The first scan now reads all remote reflogs in a single Git command instead of one command per remote branch.
- Remote risk detection now runs in parallel with operation-state and stash analysis, and multi-root repository discovery runs in parallel.

## [0.2.4] - 2026-12-02

### Added

- Stash rows show the number of changed files and the added/removed line count.

### Changed

- Removed the duplicated **Working tree changes** group header from the Changes list; staged and untracked groups keep their labels.
- Removed the **Stage all** button.
- The discard-change icon is now an undo-style arrow instead of a refresh-like glyph.
- The Command log no longer expands automatically when an action runs; open it manually when needed.

## [0.2.3] - 2026-12-02

### Changed

- Removed the left and right page padding so the sidebar content uses the full width.
- The direction toggle moved to the right of the two branch pickers and now uses vertical `↓` / `↑` arrows; clicking it reverses the direction.
- Branch action labels are shorter: **New**, **Force push**, **Delete**.
- Branch actions no longer show the context header, the **Clear** button or a description under each button.
- Action buttons are sized to their content instead of stretching to fill a grid.

## [0.2.2] - 2026-12-02

### Added

- **Changes** now works like Source Control: type a commit message and commit staged files, stage or unstage individual files, discard changes (with a native confirmation), or click a file to open it. **Stage all** stages every pending file.
- Stash and commit actions are always visible as a single inline row: **Apply / Pop / Delete** and **Cherry-pick / Create tag**. They are greyed out until the matching item is selected.

### Changed

- Selected branches are shown in blue to distinguish them from the current branch and upstream, which stay green.
- The direction toggle now keeps the remote branch on the left and the local branch on the right; only the arrow flips between `→` and `←`.
- The commit list header is now **Only mine**, and the duplicated "Commits + count" title inside the section was removed.
- Stash and commit actions no longer show a hover popover or a description under each button.

### Fixed

- The caret of the commit branch dropdown no longer overlaps its text.
- Removed the **Open Source Control** button from the Changes header.

## [0.2.1] - 2026-12-02

### Added

- **Changes** accordion: staged, unstaged and untracked files with status badges. Click a file to open it; the header button opens Source Control.
- **Checkout** button next to a selected local branch that is not the current branch.
- Clickable direction arrow in the action header to reverse remote → local and local → remote.

### Changed

- Merged the remote source/target pickers into a single **Remote branches (origin)** picker.
- Branch pickers: the whole header expands/collapses the list, and choosing a branch collapses it again.
- Clearing a local pick returns the picker to the current branch.
- Larger accordion and action icons, narrower action buttons.
- Default commit page size is now 100; reset defaults to `hard`.
- Clarified the `autoRefresh` setting description.
- Added `onCommand` activation so the view provider is registered as early as possible after opening the sidebar (installing a VSIX into a running window still requires the usual window reload).

## [0.2.0] - 2026-12-02

### Changed

- The UI moved from an editor panel to the **Branch Map** sidebar Webview view; `Open Branch Map` now focuses the sidebar.
- Replaced the two-column branch board with three branch pickers: **Remote source**, **Local** and **Remote target**. Current branch and upstream are pinned and highlighted; other branches sort newest first.
- Added collapsible sections for Branches, Stashes, Commits and Command log. Only Branches is open by default; the command log opens automatically when an action runs.
- Remote branches now show their bare names under a `Remote source (origin)` / `Remote target (origin)` heading in the common single-remote case.
- Stash rows no longer show the redundant `stash@{n}` line (it remains in the tooltip).
- Disabled action descriptions moved into hover tooltips; enabled summaries stay visible.
- The commit section can switch local branches independently, in addition to the "only my commits" filter.

### Fixed

- Hover popovers are now viewport-clamped and rendered in a portal, so they can no longer widen the page.
- Faster initial scan: Git queries run in parallel, stash parents are fetched in one batch, and remote risk probes run with bounded concurrency. Watcher scans are deduplicated, and the status bar no longer launches a full scan on activation.

### Removed

- "New branch from stash" action.
- The Editor panel and the intermediate Activity Bar launcher tree.

## [0.1.2] - 2026-12-02

### Changed

- Added a permanent "Branch Map" entry to the Activity Bar. The view shows "Open Branch Map" and the current branch.
- The status bar entry is created immediately at activation, uses a higher priority so it is not pushed into the status bar overflow, and stays visible even when repository scanning fails.
- Status bar scan failures are now written to the "Git Branch Map" output channel instead of failing silently.

## [0.1.1] - 2026-12-01

### Changed

- The status bar entry now reads "Branch Map · <current branch>" and documents that it opens the map.
- The Branch Map panel is restored automatically after a window reload or restart.
- Added an "Open Branch Map" button to the Explorer view title, next to the existing Source Control title button.

## [0.1.0] - 2026-12-01

### Added

- Two-column branch map with remote/local branches, tracking curves, current branch highlight and a stash lane.
- Connect two branches and run actions with pre-execution result prediction and disabled reasons.
- Branch actions: create, switch, pull, push, sync, merge, rebase, reset, force push, delete, rename, set upstream, create tag.
- Stash actions: apply, pop, delete, branch from stash.
- Commit actions: cherry-pick selected commits, create tag on a commit.
- Tag actions: push tag, delete local tag, delete remote tag.
- Risk model with destructive acknowledgements, protected branches, dirty-tree warnings and rewritten/rewound remote detection.
- Force push restricted to `--force-with-lease` with an explicit expected SHA.
- Preflight fetch, ref fingerprint and expired-plan protection.
- Command log drawer plus a dedicated output channel.
- Commit list with pagination and "only my commits" filtering.
- Conflict banner with Source Control handoff and abort actions.
- English and Simplified Chinese UI.
