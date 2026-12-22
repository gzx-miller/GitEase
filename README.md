# GitEase

A compact sidebar for choosing the branches you care about, previewing the result, and running real Git commands with a transparent command log.

GitEase is built around one principle: **Git should be easy to learn and easy to use**. It is designed for Git beginners and teams that want a calm, predictable branch workflow instead of deep context menus.

## 简体中文

GitEase（Git + Ease）是一个易学易用的 VS Code Git 面板：在侧边栏中完成分支选择、拉取、合并、推送、查看提交与更改、储藏、合并请求等操作。每个动作执行前都会展示目标、风险与将要运行的 Git 命令，危险操作需要明确确认。

- 侧边栏常驻，不占用编辑器区域。
- 分支、提交、更改、储藏、合并请求分区可折叠。
- 危险操作（hard reset、强制推送、删除分支、回退远端等）有明确的风险提示与确认。
- 推送使用 `--force-with-lease`，不会裸用 `--force`。
- 界面与设置说明支持简体中文和英文，跟随 VS Code 显示语言自动切换。

## Features

- **Lives in the sidebar** — the full UI is a Webview view in the Activity Bar, so it opens instantly next to your code instead of taking over the editor.
- **Two branch pickers** — choose a remote branch and a local branch. The current branch and its upstream are the default selection and stay visible above the branch pickers, so actions are ready immediately; they are pinned and highlighted in green, while your own selections are shown in blue. When the current branch is ahead of or behind its upstream, the Branches header shows a sync button with incoming (`↓`) and outgoing (`↑`) counts; click it to fetch, merge and push in one step. Click the square arrow to the right of the pickers (connected by dashed guide lines) to swap remote → local (`↓`) and local → remote (`↑`).
- **Collapsible sections** — Branches (open by default), Changes, Stashes, Commits and Command log fold away independently. The command log expands automatically when an action runs.
- **Working tree changes** — staged, unstaged and untracked files in a compact list with status badges. Files with merge conflicts appear once under **Merge Changes**, matching VS Code's Source Control view. Click a file to open it, stage or unstage it, discard its changes (with a confirmation), or type a message and commit the staged files — like the Source Control view, without leaving the sidebar.
- **Unavailable actions stay disabled** — the target, warnings, affected commits and exact commands are described in the action dialog, not in hover tooltips.
- **Danger is explicit** — destructive actions require a confirmation with evidence: affected commits, remote rewinds, lost commits, dirty working tree, protected branches.
- **Force push is controlled** — always `--force-with-lease` with an explicit expected SHA, never a bare `--force`.
- **Command log** — every run shows the exact `git` command, stdout/stderr, exit code and duration. The same log is written to the "GitEase" output channel.
- **Failures stay visible** — when a Git operation fails, a persistent banner names the action, explains the likely cause (for example local changes that would be overwritten), shows the exact failing command and links to the command log. A native VS Code error notification appears as well, so a failure is never buried only in the log.
- **Commit list** — browse all commits of a branch, load more automatically as you scroll, filter with the **Only mine** checkbox, and right-click a commit to copy its hash or message.
- **Stashes and tags** — a compact stash list with the number of files and added/removed lines in each stash, plus tag chips in the commit list (create, push, delete local/remote). Stash and commit actions stay visible in one row and are greyed out until you select a stash, commit or tag. Creating a stash is disabled when there are no changes, and clicking the selected stash again clears the selection.
- **Merge requests** — the **Merge request** action opens a dialog that shows the source → target branches and collects a title, description, assignee and reviewer. The assignee and reviewer fields accept any username and also offer a dropdown of the project's members; pin a member to keep it at the top of the list. When GitHub CLI (`gh`) or GitLab CLI (`glab`) is installed and signed in, the request is created directly and the toast links to it; otherwise a prefilled web page is offered. A **Merge requests** accordion lists all requests in the project with their state and branches, with **Open / Merged / Closed / All** filters and counts, and clicking one opens it in the browser.
- **Conflict handoff** — when a merge, rebase or cherry-pick stops on conflicts, a banner takes you to VS Code's built-in Source Control view, or lets you abort the operation.
- **English and Simplified Chinese UI** — every extension, webview and settings string ships in English and Simplified Chinese and follows the VS Code display language. Only these two locales are maintained.
- **Always one click away** — a permanent **GitEase** item in the Activity Bar, a status bar entry (`GitEase · <current branch>`), and branch icons in the Source Control and Explorer view titles.

## Requirements

- VS Code 1.90 or newer.
- Git 2.23 or newer (`git switch`).
- A folder opened in VS Code that belongs to a Git repository.

## Getting started

1. Open a Git repository in VS Code.
2. Open the sidebar from any of these entry points:
   - the **GitEase** icon in the Activity Bar;
   - the status bar item **GitEase · current branch**;
   - the branch icon in the **Source Control** or **Explorer** view title;
   - the Command Palette: **GitEase: Open GitEase**.
3. Pick a **remote branch** and/or a **local branch**. The current branch and its upstream are pinned and highlighted. Use the vertical arrow to the right of the pickers to reverse the direction, or the **Checkout** button on a selected local branch.
4. Click an action to open its dialog: the target, warnings and exact commands are described there. Confirm to run.
5. Expand **Changes**, **Stashes**, **Commits** or **Command log** only when you need them.

## Actions

| Group | Actions |
| --- | --- |
| Common | Create branch, Checkout, Pull, Push |
| Change | Merge, Reset, Force push |
| Manage & tags | Delete branch, Rename, Merge request, Create tag |
| Stash | Apply, Pop, Delete |
| Commit | Cherry-pick, Create tag on a commit |
| Tag | Push tag, Delete local tag, Delete remote tag |

The direction of an operation follows the arrow next to the branch pickers. Click the arrow to reverse it:

- Local → remote: push or force push.
- Remote → local: pull, or merge the remote branch into the local branch.
- Any branch → current branch: merge.
- Branch → branch: reset the target to the source.

Push, force push and pull are only enabled when the arrow points in their direction. Reset is only enabled when the selected local branch is the current branch and the selected remote branch is its upstream, and its dialog lets you choose soft, mixed (preselected) or hard. Selecting a branch in one picker keeps the other side, so paired actions stay available. Deleting a branch opens a dialog where you explicitly choose the local or the remote branch; nothing is preselected. When the selected local branch is the current branch, the remote branch is still offered so it can be deleted.

The sync button in the Branches header works on the current branch and its upstream. It only appears when there are incoming or outgoing commits, and stays disabled while another Git operation is in progress.

After an action runs, the result toast offers **View log**, which opens the Command log section and scrolls to it.

**Merge request** uses the selected local branch as the source and the selected remote branch (or the local branch's upstream) as the target, and stays disabled when both are the same. With GitHub CLI (`gh`) or GitLab CLI (`glab`) installed and authenticated, the title, description, assignee and reviewer are passed to the CLI and the toast opens the created request. Assignee and reviewer can be typed freely or picked from the project's member list; pinned members stay at the top of the dropdown per repository. Otherwise the extension opens the provider's prefilled create page and reminds you to finish there; Bitbucket is web-only.

## Safety model

- Actions carry a risk level: none, info, warning, destructive.
- Destructive actions always require a typed acknowledgement checkbox when "always confirm destructive actions" is enabled.
- A remote branch that was rewound or rewritten is detected and kept flagged until the remote recovers. Push and sync warn when they would restore commits that someone removed on the remote.
- Push and sync fetch first, then re-scan and re-evaluate. The confirmation shows a fingerprint of the refs; if anything moves before execution, the action is rejected.
- Deleting the current branch, resetting to a remote branch, overwriting a diverged remote without force push, and similar unsafe combinations are disabled.
- Merge, rebase and cherry-pick conflicts are never auto-resolved. Use **Resolve in Source Control** to continue in VS Code's Git integration, or **Abort**.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `gitBranchMap.confirmBeforeRun` | `true` | Show a confirmation before running an action. |
| `gitBranchMap.confirmDestructiveAlways` | `true` | Always confirm destructive actions, even when the normal confirmation is disabled. |
| `gitBranchMap.commitPageSize` | `100` | Commits loaded per page. |
| `gitBranchMap.autoRefresh` | `true` | Watch Git refs (HEAD, branches, tags) and refresh automatically; turn off to update only on manual refresh. |
| `gitBranchMap.protectedBranches` | `["main", "master"]` | Branches that get an extra warning for delete, reset, push and force push. |

## Troubleshooting

- The **GitEase** icon should appear in the Activity Bar, and the status bar should show `GitEase · <current branch>` after a window reload.
- If neither appears, open **Output → GitEase** and check for `GitEase activated`. If the output channel is missing, the extension did not activate: reload the window and confirm the extension is enabled for the current VS Code profile.
- In a Restricted Mode window, extensions are disabled until you trust the workspace.
- If the Activity Bar icon was hidden, right-click the Activity Bar, choose **Views**, and enable **GitEase**.

## Development

```bash
npm install
npm run build      # extension (esbuild) + webview (vite)
npm run typecheck  # extension and webview TypeScript
npm test           # unit + real-git integration tests
```

Press `F5` to launch the Extension Development Host, then run **Open GitEase**.

Package a VSIX:

```bash
npm run package
```

Publish to the Visual Studio Marketplace:

```bash
npx vsce login <publisher-id>   # paste a Marketplace personal access token
npm run publish                 # builds and publishes the current version
```

## Limitations

- The sidebar focuses on the branches you pick, not a full per-commit DAG.
- No interactive rebase, partial cherry-pick, signed tags, submodules, or bare `--force` push.
- One repository is displayed at a time; use the repository picker to switch.
- Conflict resolution is delegated to VS Code's built-in Git support.

## Author

Created and maintained by **Gzx Miller** ([@gzx-miller](https://github.com/gzx-miller)).

## License

MIT
