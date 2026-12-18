# streamdeck-fadester: VJster review fixes, Sprints 1 to 7, the update check and the 1.9.0 numbers, Sprints 8 to 13, then the Suite Setup pins, Sprint 14

Three plans in one file, done in this order. Sprints 1 to 7 fix what the 2026-12-18 VJster review found and a code check confirmed (update-kit/reviews/vjster-claims-checked.md has every verdict; points the owner decided, or marked DROP, there have no card). They go on branch `fix/vjster-review` and end in their own pull request. Sprints 8 to 12 are the update check and Sprint 13 the version numbers of the next Suite release (1.9.0), on `feat/update-check` (Part 2 says where it is cut from). Sprint 14 moves Suite Setup's pins to Midi Fadester 1.9.0 and Playlister 1.10.0, in a short run of its own on `pins/suite-1.9.0` once both are published.

## Run rules for every card, Sprints 1 to 14

These hold for the three plans below, on top of each plan's own sections. Where a plan section says something else, this section wins.

**The kit in the repo.** The kit is the update-kit folder on `main`; this file is update-kit/SPRINTS.md. `.gitignore` has no rule for update-kit/, so everything in it is tracked, with one exception: line 8 of `.gitignore`, START-PROMPT.md (no slash), ignores a file of that name in every folder, update-kit/ included. `tests/manifest-hygiene.test.ts` checks every file in the tree, update-kit/ included, for a BOM and for 0 bytes (it skips only names ending in START-PROMPT.md).

**The log** is update-kit/RUN-LOG.md. "Log it" anywhere in this file means one line there that starts with `NOTE <UTC time>`. Times are UTC, from `node -e "console.log(new Date().toISOString())"`.
- RUNNING lines have one form: `RUNNING <UTC time> <branch> <short sha> <what>`, where `<what>` is `start` (a fresh run), `resume, next Sprint <N>` (a run that found work already done; it writes no `start` line), or `Sprint <N>` (you start that card). RUNNING lines are a log only: nothing reads them as a lock.
- When a round ends: `Round <N>: passed <UTC time>` or `Round <N>: failed <UTC time> <reason>`, then each round-check command with its last output line.
- A blocked card: `BLOCKED Sprint <N>: <reason>`.
- update-kit/NEEDS-OWNER.md holds only what the owner must do or decide, one line each.
- Both files are tracked on `main` (the kit's pull request adds them), so every branch carries its own copy. Lines are appended, never rewritten, and committed with the next card commit or log commit.
- **Before any `git switch` or `git checkout` that leaves the current branch** (cutting `feat/update-check` or `pins/suite-1.9.0`, Resuming step 1): run `git status --short -- update-kit`. If update-kit/RUN-LOG.md is changed and `git diff -- update-kit/RUN-LOG.md` adds nothing but `RUNNING` lines (this plan writes no INFO lines), `git restore update-kit/RUN-LOG.md`: those lines only say a run started. Anything else there (NOTE, BLOCKED, a `Round <N>: failed` line, a red CI line), and any change to update-kit/NEEDS-OWNER.md, is never dropped: make a log commit with it first. On `main`, where nothing is committed, do not switch: say so in your reply and stop.

**Commit kinds.** There are exactly four. Nothing else is committed.
1. Card commit, subject `Sprint <N>: <card title>`: the card's code, tests, CHANGELOG line, TESTING item when the card has a TESTING step (Sprints 5, 7, 8, 12, 13 and 14 have none: Sprint 8 shows nothing on screen, and Sprint 9's item N.1 tries it), its review report update-kit/reviews/S<N>.md, and the RUN-LOG lines written since the last commit. Reviewed.
2. Fix commit, subject `Sprint <N> fix: <what>`, for the card whose change failed: after a red CI run, after a failed round check, or after a check that a card runs on its own commit (Sprint 13, step 16). Reviewed; the report is appended to update-kit/reviews/S<N>.md in the same commit.
3. Revert commit for a blocked card: `git revert --no-commit <sha of its card commit>`, the review on the staged diff, then `git commit -m "Revert Sprint <N>: <reason>"`. Reviewed.
4. Log commit, subject `update-kit: Round <N> log`, or `update-kit: stop` when you stop for the owner: only files under update-kit/ (RUN-LOG.md, NEEDS-OWNER.md). The one kind with no review. Before it, `git diff --cached --name-only` must list only update-kit/ paths; unstage anything else first.

**The review.** The repo's review rule is VJster's R-STD-4 in `docs/vjster/REQUIREMENTS.md`: "a Sonnet 5.5 QA pass over the diff". Fadester's own `REQUIREMENTS.md` has no review row, so Sprints 8 to 14 use the same pass. Every card has a **Requirements:** line: the requirements file and the IDs the card claims. Before each reviewed commit, stage everything, then run from PowerShell in the repo, with <file> and <IDs> from that line and <N> the card's number:
`"Review git diff --cached in this repo, read only. Check it against <file>, requirement IDs <IDs>, and against Sprint <N> in update-kit/SPRINTS.md. Rows that a later sprint of this plan rewrites are waived until that sprint: in docs/vjster/REQUIREMENTS.md R-ID-1, R-INT-1, R-INT-2, R-INT-4, R-KEY-2, R-KEY-3 and R-LNK-4 until Sprint 7; in REQUIREMENTS.md R-ID-6 until Sprint 12, for the update check only. The overrides in the plan's rules section (VJster fix rules, Update check rules, or Suite Setup pins rules) win over the requirement rows they name. Report real bugs and broken requirements, each with file, line and how it fails. No style points. Plain text, no Markdown. The last line is exactly VERDICT: PASS or VERDICT: FAIL." | claude -p --model claude-sonnet-5-5 --permission-mode plan --allowedTools "Bash(git diff:*),Bash(git show:*),Bash(git log:*),Read,Grep,Glob"`
Read the verdict from the last line, ignoring `*` and spaces around it. Compare each finding with the code. Fix the real ones (a bug gets a test) and rerun the card's tests. If the fixes changed code, stage again and run the review again: at most two more reviews for one commit. Commit when the last report says `VERDICT: PASS`, or when every finding in it was checked against the code and is not real (write why, one line each, under the report). Still open real findings after the second re-review: the card is blocked (plan, "If a card is blocked"); write the findings in update-kit/NEEDS-OWNER.md. Save the last report as update-kit/reviews/S<N>.md. For Sprint 12, <file> is `REQUIREMENTS.md` and <IDs> is `R-ID-6, and docs/vjster/REQUIREMENTS.md R-ID-5` (one review). For Sprint 14, <file> is `PUBLISHING.md` and <IDs> is `"Version numbers at a release", step 8`.
If the command exits with a code other than 0, or its last line is not a verdict, run it once more. If that fails too, write it in update-kit/NEEDS-OWNER.md, make a log commit (`update-kit: stop`) and stop. Never commit a reviewed kind without a review.

**Empty file lists.** This repo has no formatter or linter script (`package.json` has none). If you run one over a list of changed files and the list is empty, skip it: never start a formatter or linter with no file arguments, because it then works on the whole tree or waits for input.

**Pushing** (Fadester's R-STD-1, VJster's R-STD-4). A push goes out only from a passed round: its log commit, or a CI fix commit made after it.
1. Before the push: `npx vitest run tests/manifest-hygiene.test.ts` passes. Its test "enforces UTF-8 no-BOM, zero 0-byte files, SPDX GPL-2.0-or-later headers, and no banned word" reads every file in the tree.
2. `git push origin <branch>`.
3. Start the round's workflows (the plan's step 6 names them) that have no run for the pushed sha yet: `gh run list --repo jbrick2070/streamdeck-fadester --branch <branch> --commit <sha> --json workflowName` shows which already run (an open pull request starts them by itself). A plain push to these branches starts none. Then poll the same command every 10 s, for at most 3 minutes, until every workflow of the round has a run for that sha. If one has none by then, write it in update-kit/NEEDS-OWNER.md, make a log commit (`update-kit: stop`) and stop: a workflow with no run is never counted as green.
4. After the push: `git fetch origin`, then `git rev-parse HEAD` and `git rev-parse origin/<branch>` print the same sha, and `npx vitest run tests/manifest-hygiene.test.ts` passes again.
5. Watch the runs, each with a time limit. List them with `gh run list --repo jbrick2070/streamdeck-fadester --branch <branch> --commit <sha> --json databaseId,workflowName,status,conclusion,url`. For each run id:
   `$j = Start-Job { gh run watch <id> --repo jbrick2070/streamdeck-fadester --exit-status; "EXIT $LASTEXITCODE" }; if (-not (Wait-Job $j -Timeout 2700)) { Stop-Job $j; <write "<workflow> run <url> is a check still running after 45 minutes" in update-kit/NEEDS-OWNER.md, make a log commit (update-kit: stop) and stop> }; Receive-Job $j`
   `EXIT 0` is green; any other exit is red ("Red CI"). Never run `gh run watch` or `gh pr checks --watch` without this block. For a pull request's checks use the same block with `gh pr checks <branch> --repo jbrick2070/streamdeck-fadester --watch` inside it.
6. If the push is refused or step 4 fails, do not push again. Write the problem in update-kit/NEEDS-OWNER.md with a ready-to-run PowerShell block (a `cd` to the repo first, ASCII quotes) that would fix it, make a log commit (`update-kit: stop`) and stop.

**Failed round check.** If a round check fails, find the card whose change failed, make a fix commit (kind 2), rerun that card's tests and the whole round check. If it passes, write `Round <N>: passed` as usual. If it fails a second time, write `Round <N>: failed <UTC time> <reason>`, put the failing command and its last lines in update-kit/NEEDS-OWNER.md, make a log commit (`update-kit: stop`) and stop. Never start Round N+1 without a `Round <N>: passed` line in update-kit/RUN-LOG.md, and never push a round without one.

**A round of blocked cards.** A round whose cards are all blocked gets no round check and no push, and no pull request is opened for it: write it in update-kit/NEEDS-OWNER.md, make a log commit (`update-kit: stop`) and stop.

**Red CI.** A red run is fixed on the branch before the next round starts: find the card whose change failed, make a CI fix commit (kind 2), rerun that card's tests and the round check, then push it as above (steps 1 to 5, the same workflows). That push is allowed although the round has pushed once. Each red result gets the line `Round <N>: red <UTC time> <workflow> <run url>` in update-kit/RUN-LOG.md, committed with the fix commit. Count the red results per round from those lines, a whole run of the round's workflows being one: at the third red result of the same round, stop pushing, write the failing workflow, its run URL and what you tried in update-kit/NEEDS-OWNER.md, make a log commit (`update-kit: stop`) and stop.

**Resuming.** When a session starts with work already done, or after any stop, work out where things stand from git, never from memory:
1. `git fetch origin`. Then decide in this order, first match wins. "Merged" means `gh pr list --head <branch> --state merged --json number` lists one pull request; "exists" means the branch is local or on origin. Merged pull requests come first, because a merged branch may have been deleted.
   - `pins/suite-1.9.0` merged: the run is over.
   - `pins/suite-1.9.0` exists: it is the branch (Part 3).
   - `feat/update-check` merged: Part 2 is over. Go to Part 3, "Before Sprint 14".
   - `feat/update-check` exists: it is the branch (Part 2).
   - `fix/vjster-review` merged: start Part 2 with `git switch -c feat/update-check --no-track origin/main` (step 6, third point).
   - `fix/vjster-review` exists: it is the branch (Part 1).
   - None of these: a fresh run, not a resumed one.
   For the branch: if it exists only on origin, `git checkout -b <branch> origin/<branch>`; otherwise `git checkout <branch>`. If its pull request is open, carry on with step 2; step 6 deals with it.
2. Baselines first: if update-kit/RUN-LOG.md has no `baseline Part 1` NOTE (on `fix/vjster-review`) or no `baseline Part 2` NOTE (on `feat/update-check`), run "Before Sprint 1" or "Before Sprint 8" now. Then the done cards: `git log --format=%s origin/main..HEAD`. A card is done when a subject starts `Sprint <N>: `, and blocked when a later subject starts `Revert Sprint <N>:`. Redo neither. The next card is the lowest number of the branch's plan with neither.
3. Round ends: the `Round <N>:` lines in update-kit/RUN-LOG.md. A round whose cards are all done or blocked, at least one of them done, with no `Round <N>: passed` line, runs its round check now ("Failed round check" applies), writes the line, and makes its log commit. A round whose cards are all blocked: "A round of blocked cards".
4. Push: compare `git ls-remote origin refs/heads/<branch>` with `git rev-parse HEAD`. Push only when HEAD is the log commit (`update-kit: Round <N> log`) of a round whose line says passed, or a fix commit made after that log commit (and update-kit/RUN-LOG.md has fewer than three `Round <N>: red` lines for that round). Then follow "Pushing" from step 1. Any other HEAD that is ahead of origin (a card commit in the middle of a round) is never pushed: go on with the next card.
5. CI: when HEAD equals origin and HEAD is a round's log commit or CI fix commit, `gh run list --branch <branch> --commit <sha> --json workflowName,status,conclusion`. A workflow of that round with no run for that sha is started and watched now (Pushing, steps 3 and 5). A red one goes to "Red CI".
6. Pull request: `gh pr list --head <branch> --state all --json number,state,isDraft,url`.
   - None, and the round that opens it is passed, pushed and green (Round 3 for `fix/vjster-review`; Round 6 for `feat/update-check`, as a draft; Round 8 for `pins/suite-1.9.0`): create it with the plan's step 7 command.
   - An open one: do not open another. For `feat/update-check`: an open draft whose Round 7 is passed, pushed and green is marked ready with `gh pr ready <number>`; with Round 7 not passed yet, go on with Sprint 13.
   - For `fix/vjster-review` with its pull request open or merged and no `feat/update-check` yet: start Part 2 as "Update check plan, Sprints 8 to 13" says. When that pull request is merged: `git switch -c feat/update-check --no-track origin/main` (after the `git fetch origin` of step 1; never a local `main`, which may be stale). Otherwise from the tip of `fix/vjster-review`: `git switch -c feat/update-check --no-track origin/fix/vjster-review`. Do not wait for the merge.
   - A merged one for `feat/update-check`: Part 2 is over. Go to Part 3, "Before Sprint 14": it starts Sprint 14, or prints WAITING and stops.
   - A merged one for `pins/suite-1.9.0`: the run is over.
7. A dirty tree (`git status --short` prints lines): carry on only if every changed or new file belongs to the next card (named in its Steps, its "New:" line or its "Tests to write") or is under update-kit/. Otherwise list those files in update-kit/NEEDS-OWNER.md and stop. Never stash, reset, check out or delete them.
8. Append `RUNNING <UTC time> <branch> <short sha> resume, next Sprint <N>` to update-kit/RUN-LOG.md.

## Part 1: VJster review fixes, Sprints 1 to 7

### VJster fix plan, Sprints 1 to 7 (2026-12-18)

**What the owner gets**
- The Chrome extension keeps its own port and its standby when a timer wakes it, forgets tabs Chrome replaced, and still knows "the video paused last" after its background worker restarts.
- The Side Panel answers every button within 2 s, in the user's language.
- The VJster settings page in Stream Deck shows the link status as it changes, and refuses a bad port with a message instead of saving 48150.
- After an extension update, the page script in an open tab hands over to the new one, so new buttons work without reloading the tab.
- Small cleanups, and `docs/vjster/REQUIREMENTS.md` brought up to date (Loop, the `;` key, the Side Panel, standby, answer times).

**Nobody has built this.** The cards come from reading the code at commit `3018bfb`. Nothing in them has been compiled or run. You write the code and the tests.

**Who does what**
- agy (Gemini 4 Neon, in Antigravity) leads. It writes the code and the tests from the cards and commits, one card per commit, on branch `fix/vjster-review` cut from `main`. It pushes that branch after each round that passed its reviews and checks, and opens one pull request to `main` at the end. It never merges: Claude (Opus) merges green pull requests. It reads this kit from GitHub main, in the update-kit folder, by relative paths.
- Review before every commit but a log commit: "Run rules for every card, Sprints 1 to 14" (The review), against `docs/vjster/REQUIREMENTS.md`. Reports go to update-kit/reviews/S1.md to S7.md, in the card's commit.
- CI: the workflows do not run by themselves on a push to this branch, so after every round's push agy starts them by hand (step 6) and watches them; they run again by themselves on the pull request at the end. Never push a commit that failed its review or its check, and never merge red.
- Limits: no force push, no `--no-verify`, no history rewrite, no version raise and no release. Never touch the store listings or `docs/vjster/STORE.md`: the extension's store-facing text is the owner's. Never claim anything was tried by a person in Chrome, OBS, Stream Deck, or on a Mac or PC.

**Rounds.** In this order.
- Round 1: Sprints 1 to 3, the Chrome extension: the worker's wake and replaced tabs, pause times over a restart, the Side Panel's answers.
- Round 2: Sprints 4 and 5: the VJster settings page in Stream Deck, then the cleanup.
- Round 3: Sprints 6 and 7: the page-script handover after an update, then REQUIREMENTS.md.

**Before Sprint 1:** on the fresh `fix/vjster-review`, before its first commit (the same tree as `main`):
- Check the tools: `gh auth status` must say you are logged in, and the reviewer must run with the review's own flags: `"Run git log -1 --format=%h and reply with its output only." | claude -p --model claude-sonnet-5-5 --permission-mode plan --allowedTools "Bash(git log:*)"` must print the same short sha as `git log -1 --format=%h`. If either fails, write it in update-kit/NEEDS-OWNER.md and stop before any card.
- Run `npx tsc --noEmit`, `npx tsc --noEmit -p vjster-extension`, `npx tsc --noEmit -p vjster-page` and `npm test`, and log what already fails, in one line `NOTE <UTC time> baseline Part 1: <what fails, or nothing>`. Those failures are not yours to chase. (`tests/demo-kit-media.test.ts` needs Python with numpy and Pillow and ffmpeg; without them its encode tests skip.)

**One round, step by step**
1. Note the commit you start from. That is `<base>`. `git status --short` prints nothing outside update-kit/ (after a stop, see "Resuming" in the run rules). Append the RUNNING line.
2. Do the cards in order. Each card gets its own commit (run rules, kind 1) with its code, its tests, its CHANGELOG line, its `docs/vjster/TESTING.md` item when the card has that step, and its review report.
3. Before each commit but a log commit, run the review on the staged diff (run rules, "The review").
4. Run the check for this round (see "VJster fix rules, Sprints 1 to 7", Testing).
5. Write the round's line in update-kit/RUN-LOG.md (run rules, "The log"; not the changelog: users read that) and commit it as a log commit.
6. Push: `git push origin fix/vjster-review`. Then `gh workflow run streamdeck-cross-platform.yml --ref fix/vjster-review`; Round 3 also `gh workflow run tourbox-windows.yml --ref fix/vjster-review` and `gh workflow run tourbox-macos.yml --ref fix/vjster-review` (both build the VJster OBS page and read `src/vjster/shared/`). Follow "Pushing" in the run rules (the hygiene test before the push, the checks after it, watching the runs). A red run: "Red CI" in the run rules.
7. After Round 3: `gh pr create --base main --head fix/vjster-review --title "VJster: fixes from the 2026-12-18 review"`. Nothing goes live: no tag, no release. Then the update check starts at Sprint 8 without waiting for the merge: cut `feat/update-check` as "Update check plan, Sprints 8 to 13" says.

**If a step doesn't fit the code,** the card's "Done when" still decides. Reach it the smallest way and log what you did differently.

**If a card is blocked,** try its "If something doesn't fit" version first. That counts as finished. If that fails too, undo its commit with a revert commit (run rules, kind 3), log `BLOCKED Sprint <N>: <reason>`, and finish the round with the rest. The cards do not need each other, except Sprint 7, which describes Sprints 3 and 6: leave out the sentence of a sprint that was reverted. If a round still fails its review or its check, push nothing.

**At the next release, not in these sprints.** By `PUBLISHING.md`: Sprints 1, 2, 3, 5 and 6 change `vjster-extension/` or `src/vjster/shared/`, so `version` in `vjster-extension/manifest.json` goes up; Sprint 4 changes the standalone plugin, so its four-part `Version` in `com.jbrick2070.vjster.sdPlugin/manifest.json` goes up (then `node --import tsx scripts/vjster/build-profiles.ts`). Fadester for OBS carries VJster in its own version. If `npm run suite:assemble` in Sprint 4 changed any of the 13 `<lang>.json` files at the root of `io.github.jbrick2070.fadester-for-obs.sdPlugin`, PUBLISHING.md's Companion row asks for a Companion raise too. These sprints raise nothing: Sprint 13 does, at the end of Part 2.

**What nobody has tested yet.** The alarm order in a real Chrome, a real extension update over open tabs, the Side Panel, Stream Deck, OpenDeck and OBS by hand. Never write in a log, a card or the docs that it works there.

**Points the owner decided, with no card** (2026-12-18; update-kit/reviews/vjster-claims-checked.md, "Owner's decisions"). Do not change these, and log nothing as open about them:
- B2/D6: a muted video keeps counting as playing (people usually VJ with muted video). R-TGT-1 stays as is.
- B6 (Shorts): stays a hand check, `docs/vjster/TESTING.md` 1.16.
- S1: no memory of the extension id, no pinning on first connect. The latest connection wins, as R-LNK-2 says.
- S4: `ws://127.0.0.1/*` stays in `host_permissions` of `vjster-extension/manifest.json`. Removing it gives users nothing (`<all_urls>` already sets the install warning, in every build since 1.8.1, `3018bfb`) and risks the link failing under Chrome's Local Network Access rules; `docs/vjster/STORE.md` already justifies it.

### VJster fix rules, Sprints 1 to 7

For these sprints, the owner has agreed that the plan above and these rules win over `docs/vjster/REQUIREMENTS.md` on these points only:
- R-STD-4's "operator approval" and "PLAN.md updated" for each step: the approved cards are the approval; Sprint 7 updates REQUIREMENTS.md; PLAN.md is not touched.
- R-STD-4's "one git push attempt per step": agy pushes `fix/vjster-review` once per passed round, plus one push per CI fix commit (run rules, "Red CI", at most three red results a round), never to `main`.
- R-HOME-5 and R-STD-4's clean worktree: met by the branch itself in agy's own clone. Start every round with nothing outside update-kit/ in `git status --short`.
- R-STD-4's "the checks of R-TST-6" and R-TST-6's `npm test` after every code change: after each card, the three type checks and the card's own tests (its Run line); the full `npm test` runs in every round check, so nothing is pushed without it.
- R-STD-4's "commit of VJster's own paths only": card commits also carry the root `CHANGELOG.md` line and their update-kit/ files (review report, RUN-LOG lines).
- R-TST-4's "only in a clean worktree, never in the shared checkout": the Round 3 mutation run uses `--here` in agy's own clone, with nothing outside update-kit/ in `git status --short`; that clone holds no one else's work, which is what `--here` is for.
- R-INT-4's 250 ms until Sprint 7 rewrites it: Sprint 3's 2 s Side Panel bound is the agreed one; Sprint 7 writes the real bounds into R-INT-4.
- R-STD-4's "on failure hand over a copy-paste PowerShell block": met by the block in update-kit/NEEDS-OWNER.md (run rules, "Pushing", step 6).

Everything about safety, saved settings, licences and git history still applies in full: R-STD-1 (UTF-8 without BOM, LF, ASCII quotes in docs and commands, never the banned placeholder word: write "fake" or "stub"; translated texts the user reads keep their language's own punctuation, as the French Side Panel texts already use ’), the SPDX line in every new TypeScript, JavaScript, CSS and HTML file (`tests/manifest-hygiene.test.ts`), R-STD-3 (no new dependency, no new rollup plugin).

**Building**
1. One card, one commit. If the code no longer matches a step, log what differs and do the smallest version that still gives the visible result.
2. No test talks to Chrome, Stream Deck or the internet. The fakes are `fakeChrome`, `fakeWindow`, `fakeRuntime` and `fakeSocketFactory` in `tests/vjster-ext-wiring.test.ts`, `setup` in `tests/vjster-ext-router.test.ts`, `loadPage` in `tests/vjster-pi-language.test.ts`, and `DeckSim` (`scripts/vjster/deck-sim.ts`) in `tests/vjster-plugin-e2e.test.ts`.
3. Never change: the extension's stored keys that exist (`vjster.port`, `vjster.allSites`, `vjster.pinnedTab`, `vjster.hotkeys`, `vjster.linkStandby`, `vjster.everLinked`, `vjster.reloadTabs`), the plugin's global settings keys (`port`, `extensionIds`, `obsToken`, `obsAlwaysOn`, `language`), the link protocol on the WebSocket (`PROTOCOL_VERSION` and the message shapes in `src/vjster/shared/protocol.ts`), any manifest's permissions or version, `docs/vjster/STORE.md`, the store listings, the CI workflows. Sprint 6 changes the two page-message tags in `vjster-extension/src/messages.ts` on purpose; no other card does. If a card seems to need any other of these, it is blocked.
4. Generated files are made by their script, never by hand: `com.jbrick2070.vjster.sdPlugin/ui/i18n.js` by `node --import tsx scripts/vjster/make-pi-strings.ts`; the suite's copies in `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/` and `io.github.jbrick2070.fadester-for-obs.sdPlugin/vjster/` by `npm run suite:assemble`.
5. Every `from` text in `scripts/vjster/run-mutation-checks.ts` `MUTATIONS` must still appear exactly once in its file (`tests/vjster-mutations.test.ts` checks it in `npm test`). Each card's "Keep as is" names the ones next to its change.

**Testing**
1. For a bug fix, write the card's test first and see it fail. Then make the change and see it pass.
2. After each card: the card's "Run:" line. Every Run line of Sprints 1 to 6 ends with the three type checks: `npx tsc --noEmit`, `npx tsc --noEmit -p vjster-extension` and `npx tsc --noEmit -p vjster-page`.
3. Round check: the three type checks, `npm test`, `node --import tsx scripts/suite/assemble.ts --check`, and `npx rollup -c vjster-extension/rollup.config.mjs` (builds the extension into `vjster-extension/bin`, which git ignores). Round 3 also, with nothing outside update-kit/ in `git status --short`: `node --import tsx scripts/vjster/run-mutation-checks.ts --here` (see the R-TST-4 point above); its last line must be `=== N killed, 0 survived, 0 errors ===`.
4. A test that fails only under the full `npm test` may be rerun once, alone, with nothing else running. Log its name. If it fails again, it is real: fix it.
5. If a review fix changes code, rerun that card's tests.

**Never skip:** the three type checks, `assemble.ts --check`, the extension build, the review before each commit.

#### Sprint 1: the worker waits for its settings, and forgets replaced tabs (B1, B8)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** with a custom port, or with a second Chrome profile standing by, the extension stays on its own port and keeps standing by after Chrome wakes its worker with the one-minute timer. A tab that Chrome swapped for a prerendered page stops being the deck's target at once.

**Needs first:** nothing.

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-LNK-1, R-LNK-3, R-TGT-1, R-TST-3.

**Read first**
- `vjster-extension/src/worker-core.ts` `installWorker`: the `c.alarms.onAlarm` listener, `boot()`, `const booted = boot();`, the `c.tabs.onRemoved` listener, `WorkerChrome`.
- `vjster-extension/src/link-client.ts` `LinkClient.ensure`, `LinkClient.start`.
- `vjster-extension/src/chrome.d.ts`, `namespace tabs`.
- `tests/vjster-ext-wiring.test.ts` `fakeChrome`, `fakeSocketFactory`, `bootWorker`, the test "reconnects on its own alarm only".

**Know this first**
- `ensure()` calls `start()` when the client is not running, and `start()` returns at once when it is. So an alarm that runs before `boot()` has read storage opens `ws://127.0.0.1:48150/` with no standby, and `boot()`'s own `link.start({ standby })` then does nothing.
- `booted` is declared after the listeners. The listener reads it only when the alarm fires, after `installWorker` has returned, so there is no use before declaration.
- `background.ts` passes `chrome` cast to `WorkerChrome`, so a new member there must be optional for the older fakes. The fakes that call `installWorker` are all in `tests/vjster-ext-wiring.test.ts` (`bootWorker` and five direct calls); `fakeChrome` builds every one of them.
- If `boot()` rejects (a storage read that fails), the alarm's `ensure()` still runs: it starts the link on whatever `port` holds (`readPort(undefined)`, 48150, when the port was never read) and without standby. That is today's behaviour after a failed boot, and the only way the extension can link at all then; the next `boot()` of a new worker reads the stored port again.
- Chrome's documentation for `tabs.onReplaced` says only that a tab was replaced by another (prerendering or instant); it does not say whether `tabs.onActivated` follows for the new tab. So the router moves the window's active-tab entry to the new tab itself. If Chrome also sends `onActivated`, it sets the same value again, which changes nothing.
- Discarded tabs are left as they are on purpose: `tabs.onUpdated` fires for every tab change in Chrome and would keep waking the worker. A discarded tab drops out when the next intent cannot reach it (`Router.intent`, the `!delivered` branch).

**Steps**
1. `vjster-extension/src/worker-core.ts`, the `c.alarms.onAlarm` listener: change its body to `if (alarm.name === ALARM) void booted.catch(() => undefined).then(() => link.ensure());`. Above it, extend the comment: "It waits for boot(): an alarm that woke the worker must not start the link before the stored port and standby are read."
2. Same file, `WorkerChrome` `tabs`: add `onReplaced?: Listener<[number, number]>;` after `onAttached`, with the comment `/** A prerendered tab took this one's place: (addedTabId, removedTabId). */`.
3. Same file, after the `c.tabs.onRemoved` listener: add
   `c.tabs.onReplaced?.addListener((addedTabId, removedTabId) => {` / `notedNoQuality.delete(removedTabId);` / `router.tabReplaced(addedTabId, removedTabId);` / `});`, with the comment "A tab Chrome swapped for another is gone without onRemoved."
   `vjster-extension/src/router.ts`, after `tabRemoved`: add `tabReplaced(addedTabId: number, removedTabId: number): void`, doc comment "Chrome swapped a prerendered tab in: it takes the old tab's place as its window's active tab, and the old tab is gone." Body: `for (const [w, t] of this.activeByWindow) if (t === removedTabId) this.activeByWindow.set(w, addedTabId);` then `this.tabRemoved(removedTabId);`. The new tab joins the registry once its video plays, like any tab.
4. `vjster-extension/src/chrome.d.ts`, `namespace tabs`, after `onAttached`: `const onReplaced: { addListener(cb: (addedTabId: number, removedTabId: number) => void): void };`.
5. `tests/vjster-ext-wiring.test.ts` `fakeChrome` `tabs`: add `onReplaced: event<[number, number]>()` after `onAttached`.
6. Same file, test "reconnects on its own alarm only": add `await flush();` after each of the two `c.alarms.onAlarm.fire(...)` lines.
7. Write the two tests below.
8. `docs/vjster/TESTING.md`, section 1: add the item after the last one there (at `3018bfb` the last is 1.16, so 1.17): "1.17 **Worker wake on a custom port.** Set the options page's port to 48155 and start a VJster plugin on 48155 (2.1). Wait until `chrome://serviceworker-internals` shows VJster's worker stopped (about 30 s with the deck idle), then wait for the next minute. Expected: the toolbar icon is in colour again and the plugin's settings page says connected; nothing connects to 48150. Not run yet."
9. `CHANGELOG.md`, under `## Unreleased`, after the `### VJster Chrome extension 1.8.1` section already there (PR 104): add `### VJster fixes`, `#### Fixed`, and the lines `- Chrome extension: when Chrome woke the extension with its one-minute timer, it could connect on the default port and take the link back from another Chrome profile; it now waits for its settings first.` and `- Chrome extension: a tab that Chrome replaced with a prerendered page no longer stays the controlled tab.`

**New:** `onReplaced`, `tabReplaced`, the router test "a replaced tab hands its window's active place to the new tab (B8)", and in the wiring test file the tests "waits for the stored port and standby before an alarm reconnects (B1)" and "forgets a tab that Chrome replaced (B8)"

**Keep as is**
- `boot()`, `LinkClient.ensure()` and `LinkClient.start()`: only the alarm listener changes.
- The mutation flip texts in this file: `if (sender.id !== c.runtime.id || tabId === undefined || sender.frameId !== 0) return;`, `router.pageState(tabId, sender.tab?.windowId ?? -1, s, message.host, message.inReplyTo, message.played);`, `const allowedHost = (host: string | null): boolean => allSites || (host !== null && isYouTubeHost(host));`, `if (wanted && have.length < ALL_SITES_IDS.length) {`, `const path = link.connected ? LINKED_ICONS : UNLINKED_ICONS;`.
- `Router.tabRemoved`: reused as it is, called from `tabReplaced`.

**Tests to write** (in `tests/vjster-ext-wiring.test.ts`, describe "service worker wiring (R-LNK-3, R-TGT-1..4)")
- "waits for the stored port and standby before an alarm reconnects (B1)": `const fake = fakeChrome({ standby: true }); const sockets = fakeSocketFactory();` then `const worker = installWorker({ chrome: fake.c as unknown as WorkerChrome, openSocket: sockets.openSocket, now: () => 0, random: () => 0.5 });` and at once, before any `await`, `fake.c.alarms.onAlarm.fire({ name: ALARM });`. Then `await worker.booted; await flush();`. Expect `sockets.opened.map((o) => o.url)` to equal `["ws://127.0.0.1:48151/?standby=1"]`. End with `worker.link.stop();`. Before the fix it holds `ws://127.0.0.1:48150/` first.
- "forgets a tab that Chrome replaced (B8)": `const { c, worker } = await bootWorker();` fire a `page-state` with `playingState`, host `"a.example"`, `played: true`, from `{ tab: { id: 8, windowId: 2 }, frameId: 0, id: c.runtime.id }`; expect `worker.router.target()` to be 8; `c.tabs.onReplaced.fire(9, 8);` expect `worker.router.target()` to be null. End with `worker.link.stop();`.
- `tests/vjster-ext-router.test.ts`, "a replaced tab hands its window's active place to the new tab (B8)": `const { router } = setup();` `router.focusChanged(1); router.tabActivated(8, 1);` `router.pageState(8, 1, playing(), "www.youtube.com", null);` `router.tabReplaced(9, 8);` `router.pageState(9, 1, playing(), "www.youtube.com", null);` `router.pageState(10, 1, playing(), "www.youtube.com", null);` Expect `router.target()` to be 9: two tabs play, and 9 is the focused window's active tab although tab 10 started later. Without the move it is 10.
- Run: `npx vitest run tests/vjster-ext-wiring.test.ts tests/vjster-ext-link.test.ts tests/vjster-ext-router.test.ts tests/vjster-mutations.test.ts`, then the three type checks (`npx tsc --noEmit`, `npx tsc --noEmit -p vjster-extension`, `npx tsc --noEmit -p vjster-page`).

**Done when**
- The run line passes, and the three new tests failed before steps 1 to 3 (log it).
- `git grep -n "link.ensure()" -- vjster-extension/src/worker-core.ts` shows it only inside `booted.catch(() => undefined).then(`.
- `git grep -c "onReplaced" -- vjster-extension/src/worker-core.ts vjster-extension/src/chrome.d.ts tests/vjster-ext-wiring.test.ts` shows each file.

**If something doesn't fit:** do step 1 and its test alone, leave `onReplaced` out, and log it.

#### Sprint 2: "paused last" survives a worker restart (B5)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** pause video A, later pause video B, leave the deck alone until Chrome stops VJster's worker, then turn a dial. B is the target, as R-TGT-1 says; before, the tab with the lower id won.

**Needs first:** nothing.

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-TGT-1, R-LNK-3, R-TST-3.

**Read first**
- `vjster-extension/src/router.ts` `RouterDeps`, `Router.pageState`, `Router.tabRemoved`, `Router.forgetHosts`, `Router.restorePin`.
- `src/vjster/shared/target.ts` `chooseTarget`, `byNewest`: null times rank last, ties go to the lower tab id.
- `vjster-extension/src/worker-core.ts` `installWorker`: the `new Router({` deps (`savePin`), `boot()`.
- `vjster-extension/src/settings.ts`: the `*_KEY` constants.
- `tests/vjster-ext-wiring.test.ts` `fakeChrome` (`storage.session.get` ignores its keys), `WorkerOpts`, the test "saves the pin in session storage".

**Know this first**
- Times come from `deps.now()`, which is `Date.now()` in `background.ts`, so stored times stay comparable after a restart.
- Bridge messages are handled at once, not behind `booted`, so a tab can rejoin before `boot()` has read the stored times. `restoreTimes` must therefore also fill a tab that is already tracked.
- A rejoining tab that was playing before the restart and still plays must keep its stored `lastPlayAt`, not get `now`: the stored `playing` flag is what tells.
- Chrome's tab ids are unique within a browser session, and `chrome.storage.session` ends with it, so a stored entry never meets another tab with the same id.

**Steps**
1. `vjster-extension/src/settings.ts`: add `export const TAB_TIMES_KEY = "vjster.tabTimes";` after `PIN_KEY`, with the comment `/** Session storage: each tracked tab's [playing, lastPlayAt, lastPauseAt], so a restarted worker keeps "paused last" (R-TGT-1). */`.
2. `vjster-extension/src/router.ts`: add `export type TabTimes = Record<string, readonly [boolean, number | null, number | null]>;` above `RouterDeps`. In `RouterDeps`, after `savePin`: `/** Remember every tracked tab's play and pause times across service worker restarts. */ saveTimes?(times: TabTimes): void;`.
3. `Router`: add the field `private readonly restoredTimes = new Map<number, { readonly playing: boolean; readonly lastPlayAt: number | null; readonly lastPauseAt: number | null }>();` with the comment "Times read back after a restart, for tabs that have not reported yet."
4. `Router.restoreTimes(stored: unknown): void`, after `restorePin`. Nothing happens unless `stored` is a plain object (not null, not an array). An entry counts only when its key matches `/^(0|[1-9]\d*)$/` and `Number(key) <= Number.MAX_SAFE_INTEGER`, and its value is an array of exactly three items: a boolean, then two items that are each `null` or a number that is finite and not below 0. Every other entry is skipped. For each entry `[playing, lastPlayAt, lastPauseAt]`:
   - if `this.tabs` has that id (the tab reported before `boot()` got here), replace its record with `lastPlayAt: playing && record.playing ? (lastPlayAt ?? record.lastPlayAt) : (record.lastPlayAt ?? lastPlayAt)` and `lastPauseAt: record.lastPauseAt ?? lastPauseAt`. A tab that played before the restart and still plays got `now` as its start when it rejoined; the stored start replaces it, as "Know this first" says;
   - else put `{ playing, lastPlayAt, lastPauseAt }` in `restoredTimes`.
   Then `this.pushIfTargetChanged();` and `this.deps.onStateChange?.();`.
5. `Router.pageState`, inside the `} else if (before || state.playing || played) {` branch: first `const prior = before ?? this.restoredTimes.get(tabId);` and `this.restoredTimes.delete(tabId);`. Compute `playStarted` and `paused` from `prior` instead of `before` (`prior?.playing ?? false`), and take `lastPlayAt`/`lastPauseAt` from `prior` where they now take them from `before`. After `this.tabs.set(...)`: `if (playStarted || paused) this.deps.saveTimes?.(this.timesNow());`.
6. `Router.tabRemoved`, `Router.forgetHosts` and the `if (state.rate === null) {` branch of `Router.pageState` (the tab has no video any more): also `this.restoredTimes.delete(tabId)` for each tab they drop. After dropping, each of the three calls `this.deps.saveTimes?.(this.timesNow());` when it dropped a tab from `this.tabs` or `restoredTimes`, so session storage never keeps a tab that is gone.
7. `private timesNow(): TabTimes`: one entry per tab in `this.tabs` (`[record.playing, record.lastPlayAt, record.lastPauseAt]`) and per entry left in `restoredTimes`, keyed by the tab id as a string.
8. `vjster-extension/src/worker-core.ts`: import `TAB_TIMES_KEY`. In the `new Router({` deps, after `savePin`: `saveTimes: (times) => void c.storage.session.set({ [TAB_TIMES_KEY]: times }).catch(() => undefined),`.
9. Same file, `boot()`: right after `router.restorePin(...)`, add `router.restoreTimes(await c.storage.session.get(TAB_TIMES_KEY).then((stored) => stored[TAB_TIMES_KEY], () => undefined));`. It must come before `refreshAll()`.
10. `tests/vjster-ext-wiring.test.ts`: `WorkerOpts` gets `times?: unknown`; `fakeChrome`'s `session.get` returns `...(opts.times === undefined ? {} : { "vjster.tabTimes": opts.times })` as well.
11. Same file, test "saves the pin in session storage": change its last line to `expect(sessionSets.filter((s) => "vjster.pinnedTab" in s)).toEqual([{ "vjster.pinnedTab": 5 }]);` (the playing report now saves times too).
12. `docs/vjster/TESTING.md`, section 1, next item (1.18 if Sprint 1 added 1.17): "1.18 **Paused last, after a worker restart (R-TGT-1).** With 1.3 running, play and pause a video in tab A, then in tab B. Stop the stub server and wait until `chrome://serviceworker-internals` shows VJster's worker stopped. Start the stub server again. Expected: the first state it gets is tab B's. Not run yet."
13. `CHANGELOG.md`, under `### VJster fixes` `#### Fixed`: append `- Chrome extension: "the video paused last" is kept when Chrome restarts the extension's background worker, so the deck goes on controlling it.`

**New:** `TAB_TIMES_KEY`, `vjster.tabTimes`, `TabTimes`, `saveTimes`, `restoredTimes`, `restoreTimes`, `timesNow`, and the tests named below

**Keep as is**
- `src/vjster/shared/target.ts` `chooseTarget` and `byNewest`.
- The mutation flip texts in `router.ts`: `    } else if (before || state.playing || played) {`, `    if (inReplyTo !== null && this.claim(inReplyTo, tabId)) {`, `    if (inReplyTo === null || !this.claim(inReplyTo, tabId)) return;`, `      void this.deps.sendToTab(tabId, stamped).then((delivered) => {`, and the two-line `this.deps.refreshTabs();` / `// A new link knows nothing` text in `linkOpened`.
- `PIN_KEY` and how the pin is saved.

**Tests to write**
- `tests/vjster-ext-wiring.test.ts`, describe "service worker wiring (R-LNK-3, R-TGT-1..4)", "keeps the tab paused last over a worker restart (B5)": `const { c, worker } = await bootWorker({ times: { "7": [false, 1500, 2000], "9": [false, 1600, 3000] } });` Fire `page-state` reports with `{ ...playingState, playing: false }`, host `"a.example"`, `played: true`, from tab 7 then tab 9, both `windowId: 2`. Expect `worker.router.target()` to be 9. Before the fix it is 7.
- Same describe, "saves play and pause times in session storage": `bootWorker()`, a playing report from tab 7 (`windowId: 2`), then a paused one. Expect the last `sessionSets` entry with `"vjster.tabTimes"` to be `{ "vjster.tabTimes": { "7": [false, <a number>, <a number>] } }` (check the shape and that the third item is not null).
- `tests/vjster-ext-router.test.ts`, new describe "Router: stored times (B5)":
  - A playing tab keeps its stored start: `restoreTimes({ "5": [true, 100, null] })`, then `pageState(6, 1, playing(), "www.youtube.com", null)`, then `pageState(5, 1, playing(), "www.youtube.com", null, true)`. No window is focused, so the later start wins: `target()` is 6 (tab 5 started at 100). Without the stored start, tab 5 would get the newest time and win.
  - A tab that reported before `restoreTimes`: `pageState(5, 1, paused(), "www.youtube.com", null, true)`, `pageState(6, 1, paused(), ...)` then `restoreTimes({ "5": [false, null, 50], "6": [false, null, 900] })`: `target()` is 6.
  - A playing tab that rejoined before `restoreTimes` gets its stored start back (this exact order): `pageState(6, 1, playing(), "www.youtube.com", null)`, then `pageState(5, 1, playing(), "www.youtube.com", null, true)` (tab 5 now has the newer start and wins), then `restoreTimes({ "5": [true, 100, null] })`: `target()` is 6.
  - Bad input is skipped: `restoreTimes(null)`, `restoreTimes([])`, `restoreTimes({ "x": [false, 1, 2], "-1": [false, 1, 2], "05": [false, 1, 2], "5.0": [false, 1, 2], "5": [false, "1", 2], "6": [1, 2], "7": [false, -1, 2], "8": [false, 1, Infinity] })` throw nothing and change no target.
- `tests/vjster-ext-wiring.test.ts`, same describe, "forgets the times of a closed tab": `bootWorker()`, a playing report from tab 7, then `c.tabs.onRemoved.fire(7)`. The last `sessionSets` entry with `"vjster.tabTimes"` is `{ "vjster.tabTimes": {} }`.
- Run: `npx vitest run tests/vjster-ext-wiring.test.ts tests/vjster-ext-router.test.ts tests/vjster-target.test.ts tests/vjster-mutations.test.ts tests/vjster-plugin-e2e.test.ts`, then the three type checks (`npx tsc --noEmit`, `npx tsc --noEmit -p vjster-extension`, `npx tsc --noEmit -p vjster-page`).

**Done when**
- The run line passes; "keeps the tab paused last over a worker restart (B5)" failed before steps 2 to 9 (log it).
- `git grep -n "restoreTimes" -- vjster-extension/src/worker-core.ts` shows one call, above `refreshAll();` in `boot()`.

**If something doesn't fit:** store only `lastPauseAt`: each entry is `[false, null, lastPauseAt]`, the same `TabTimes` type, so at least "paused last" survives; log it.

#### Sprint 3: the Side Panel always answers, in the user's language (B7, B10)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** a Side Panel button whose tab never answers shows "No video to control in that tab." after 2 s instead of nothing. Every Side Panel error is in the browser's language (13 languages), not in English.

**Needs first:** nothing.

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-INT-4, R-BEH-4, R-I18N-1.

**Read first**
- `vjster-extension/src/router.ts` `RouterDeps`, `Router.panelIntent`, `Router.cancelPanelAwaited`, `PanelOutcome`, `MAX_AWAITED`.
- `vjster-extension/src/worker-core.ts`: the `new Router({` deps.
- `vjster-extension/src/sidepanel.ts` `dispatch`, `render`, the `pagehide` listener at the end, the `text` helper.
- `vjster-extension/src/messages.ts` `tabLine`, `linkLine`, `readPanelIntentReply`.
- `vjster-extension/_locales/en/messages.json` and the other 12 folders.
- `tests/vjster-ext-i18n.test.ts`, test "has every message the manifest, the options page, the Side Panel and their scripts use, and uses every message".
- `tests/vjster-ext-router.test.ts` `setup`.

**Know this first**
- `cancelPanelAwaited` has no caller, and it selects by tab: a timer for one request would also cancel a newer request to the same tab. The timer below is per request id, and `cancelPanelAwaited` is deleted.
- Neither `Router` nor `WorkerEnv` has timers. The timer comes in as a new optional dependency, so `setup`, `DeckSim` and every other `new Router({` keep working without it.
- The deck already stops waiting after `PENDING_MS` (1500, `src/vjster/plugin/controllers.ts`); this card is for the Side Panel only.
- The i18n test finds the keys a script uses only as `text("...")` in `sidepanel.ts` or `name: "..."` in `messages.ts`, and fails on a key that is missing or unused. So the three key names are written as `name: "..."` literals in `messages.ts`.

**Steps**
1. `vjster-extension/src/router.ts`: add `export const PANEL_ANSWER_MS = 2000;` after `MAX_AWAITED`, with the comment `/** How long a Side Panel request waits for its tab before it is answered with an error. */`. In `RouterDeps`, after `newId`: `/** Run fn once after ms (the Side Panel's answer time) and return a function that cancels it; without it a request waits for its tab. */ afterMs?(fn: () => void, ms: number): () => void;`.
2. `Router.panelAwaited`'s entry type gets `cancelTimer?: () => void`. `Router.panelIntent`, inside the `new Promise`: create the entry first, `const entry: { readonly tabId: number; readonly resolve: (outcome: PanelOutcome) => void; cancelTimer?: () => void } = { tabId, resolve };`, put it with `this.panelAwaited.set(id, entry);` (in place of the object literal there now), then `entry.cancelTimer = this.deps.afterMs?.(() => this.expirePanel(id), PANEL_ANSWER_MS);`. Everywhere else the router takes an entry out of `panelAwaited` and resolves it (in `pageState`, `pageError`, `tabRemoved`, the `MAX_AWAITED` loop and the not-delivered branch of `panelIntent`), call `entry.cancelTimer?.()` (`dropped?.cancelTimer?.()` in the loop) right before its `resolve`, so a timer never outlives its request.
3. Replace `cancelPanelAwaited` with `private expirePanel(id: string): void`: get the entry for `id`; if there is none, return; delete it and resolve `{ ok: false, code: "no-video", message: "the video's tab did not answer in time" }`.
4. `vjster-extension/src/worker-core.ts`: `WorkerEnv` gets `/** Timers for the Side Panel's answer time; tests pass their own. */ afterMs?(fn: () => void, ms: number): () => void;`. In the `new Router({` deps add `afterMs: env.afterMs ?? ((fn, ms) => { const timer = setTimeout(fn, ms); return () => clearTimeout(timer); }),`.
   `vjster-extension/src/messages.ts` `readPanelIntentReply`: an unknown code now falls back to `"internal"`, not `"unsupported"`. Reason: a code this panel does not know comes from a newer or broken worker, so nothing says the player refused; the panel then shows `panelErrorOther` ("That didn't work. Try again."), which claims nothing false, where `panelErrorUnsupported` would blame the video's player.
5. `vjster-extension/src/messages.ts`, after `tabLine`: add `export function panelErrorLine(code: ErrorCode): { readonly name: "panelErrorNoVideo" | "panelErrorUnsupported" | "panelErrorOther" }`. It returns `{ name: "panelErrorNoVideo" }` for `"no-video"`, `{ name: "panelErrorUnsupported" }` for `"unsupported"`, else `{ name: "panelErrorOther" }`. Doc comment: "The Side Panel's error line for an error code, as a message name (the reply's own message is English, for logs)."
6. `vjster-extension/src/sidepanel.ts`: import `panelErrorLine` from the same messages module as `tabLine`. In `dispatch`, change `if (!reply.ok) $<HTMLElement>("panel-error").textContent = reply.message;` to `if (!reply.ok) $<HTMLElement>("panel-error").textContent = text(panelErrorLine(reply.code).name);`.
7. Same file, dead code (A1): delete `let lastActiveTabId: number | null = null;`, the two `lastActiveTabId = tabHere;` lines and `void lastActiveTabId;`; delete `btn.dataset.extended = extended ? "1" : "0";` and the `const extended = ...` line in `render` (nothing else reads it).
8. The 13 `vjster-extension/_locales/<lang>/messages.json`: after `tabNone`, add `panelErrorNoVideo`, `panelErrorUnsupported`, `panelErrorOther`, each `{ "message": "..." }`, with the texts in the table below, in the same order in every file.
9. `docs/vjster/TESTING.md`, section 1, next item (1.19 if Sprints 1 and 2 added theirs): "1.19 **Side Panel errors.** Set Chrome's language to Deutsch and open the Side Panel on a playing YouTube video. In that video's tab open DevTools (F12) and pause the page with **Pause script execution** (F8) in the **Sources** panel, so its scripts cannot answer. Press Play in the Side Panel. Expected: 'In diesem Tab gibt es kein Video zu steuern.' within 2 s, and Play stays enabled. Resume the page with F8. Not run yet." (Closing the tab cannot show this: the panel disables Play as soon as the tab is gone.)
10. `CHANGELOG.md`, under `### VJster fixes` `#### Fixed`: append `- Chrome Side Panel: a button whose tab does not answer shows an error after 2 s instead of nothing, and its errors are in the browser's language (13 languages).`

| Language | `panelErrorNoVideo` | `panelErrorUnsupported` | `panelErrorOther` |
|---|---|---|---|
| en | No video to control in that tab. | This video's player can't do that. | That didn't work. Try again. |
| de | In diesem Tab gibt es kein Video zu steuern. | Der Player dieses Videos kann das nicht. | Das hat nicht geklappt. Bitte erneut versuchen. |
| es | No hay ningún vídeo que controlar en esa pestaña. | El reproductor de este vídeo no puede hacer eso. | No ha funcionado. Inténtalo de nuevo. |
| fr | Aucune vidéo à contrôler dans cet onglet. | Le lecteur de cette vidéo ne peut pas faire cela. | Cela n’a pas fonctionné. Réessayez. |
| it | Nessun video da controllare in quella scheda. | Il player di questo video non può farlo. | Non ha funzionato. Riprova. |
| ja | そのタブには操作できる動画がありません。 | この動画のプレーヤーではその操作はできません。 | うまくいきませんでした。もう一度お試しください。 |
| ko | 그 탭에는 제어할 동영상이 없습니다. | 이 동영상의 플레이어는 그 기능을 지원하지 않습니다. | 작업하지 못했습니다. 다시 시도하세요. |
| nl | Geen video om te bedienen in dat tabblad. | De speler van deze video kan dat niet. | Dat is niet gelukt. Probeer het opnieuw. |
| pt_BR | Não há vídeo para controlar nessa guia. | O player deste vídeo não consegue fazer isso. | Não funcionou. Tente de novo. |
| ru | В этой вкладке нет видео для управления. | Плеер этого видео так не умеет. | Не получилось. Попробуйте ещё раз. |
| tr | O sekmede kontrol edilecek bir video yok. | Bu videonun oynatıcısı bunu yapamıyor. | Bu işe yaramadı. Yeniden deneyin. |
| zh_CN | 该标签页中没有可控制的视频。 | 此视频的播放器无法执行该操作。 | 操作未成功，请重试。 |
| zh_TW | 該分頁中沒有可控制的影片。 | 此影片的播放器無法執行該操作。 | 操作未成功，請再試一次。 |

**New:** `PANEL_ANSWER_MS`, `afterMs`, `cancelTimer`, `expirePanel`, `panelErrorLine`, `panelErrorNoVideo`, `panelErrorUnsupported`, `panelErrorOther`

**Keep as is**
- `Router.intent` and the deck's path: no timer there.
- The English `message` texts in `panelIntent` and `tabRemoved` (logs and the worker's reply keep them).
- `bridge-core.ts` `replyAllowed`: a dropped answer now ends in the 2 s error.
- The flip text `      void this.deps.sendToTab(tabId, stamped).then((delivered) => {`.
- `mountSettings(document, { pollLink: false })` and the panel's `REFRESH_MS` poll.

**Tests to write**
- `tests/vjster-ext-router.test.ts`: `setup` gets a second parameter `afterMs?: (fn: () => void, ms: number) => void` and passes it in the deps. New describe "Router: a Side Panel request always gets an answer (B7)":
  - `const timers: { fn: () => void; ms: number }[] = []; const { router } = setup(true, (fn, ms) => timers.push({ fn, ms }));` `router.pageState(5, 1, playing(), "www.youtube.com", null);` Start two `router.panelIntent(intent({ type: "transport.toggle" }))` calls. Expect `timers.map((t) => t.ms)` to equal `[PANEL_ANSWER_MS, PANEL_ANSWER_MS]`. Run `timers[0].fn()`: the first resolves to `{ ok: false, code: "no-video", message: "the video's tab did not answer in time" }`; the second is still waiting (race it with `Promise.resolve("waiting")` after one `await Promise.resolve()`). Run `timers[1].fn()`: the second resolves with `ok: false`. Before the fix `timers` stays empty.
  - A request answered first (`pageState` with `inReplyTo` set to the stamped id from `toTabs`) resolves `{ ok: true }`, and its timer's cancel function was called (the fake `afterMs` returns `() => { cancelled++; }`; expect `cancelled` to be 1). Firing the timer anyway changes nothing.
- `tests/vjster-ext-wiring.test.ts`, after the test "commands and observes a tab from the Side Panel with the WebSocket link completely down, and guards stale A–B target clicks": "a Side Panel button whose tab never answers gets an error (B7)". Build the worker like `bootWorker` does, but pass `afterMs: (fn, ms) => { timers.push({ fn, ms }); return () => undefined; }` in the env. Let tab 7 report `playingState` (`played: true`), then fire the same `panel-intent` message as that test, with `intent: { v: 1, id: "ui-9", target: "browser", type: "transport.toggle" }`, `activeTabId: 7`, `expectedTarget: 7`, and the `panelSender` from that test. The fake tab never answers. `await flush();` expect `timers.map((t) => t.ms)` to equal `[PANEL_ANSWER_MS]`; run `timers[0].fn()`, `await flush();` expect the reply to match `{ ok: false, code: "no-video" }`. End with `worker.link.stop();`.
- `tests/vjster-ext-messages.test.ts`: `readPanelIntentReply({ ok: false, code: "from-a-newer-worker", message: "m", status: { link: { state: "down", port: 48150 }, target: null, state: { rate: null } } })` has `code: "internal"`.
- `tests/vjster-ext-messages.test.ts`: `panelErrorLine("no-video")`, `("unsupported")`, `("internal")`, `("bad-message")` give `panelErrorNoVideo`, `panelErrorUnsupported`, `panelErrorOther`, `panelErrorOther`.
- `tests/vjster-ext-i18n.test.ts`: it must pass with the three keys in all 13 folders. Add one source check to the test "has every message the manifest, the options page, the Side Panel and their scripts use, and uses every message": `expect(sidepanel).not.toContain("reply.message")`.
- Run: `npx vitest run tests/vjster-ext-router.test.ts tests/vjster-ext-messages.test.ts tests/vjster-ext-i18n.test.ts tests/vjster-ext-wiring.test.ts tests/vjster-mutations.test.ts`, then the three type checks and `npx rollup -c vjster-extension/rollup.config.mjs`.

**Done when**
- The run line passes; the B7 test failed before steps 1 to 3 (log it).
- `git grep -n "cancelPanelAwaited\|lastActiveTabId\|dataset.extended" -- vjster-extension/src` finds nothing.
- `git grep -c "panelErrorOther" -- "vjster-extension/_locales/*/messages.json"` lists 13 files with 1 each.

**If something doesn't fit:** do steps 1 to 4 (the timer) and leave the English text; log it. The translated line then becomes its own card.

#### Sprint 4: the VJster settings page follows the link, and refuses a bad port (B3, B9)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** with a VJster action's settings open, installing or enabling the Chrome extension turns the status line to "connected" by itself, and a saved port change shows its result without reopening the page. Typing 80 as the port and pressing **Save link settings** shows "Use a whole number from 1024 to 65535; 48150 is the default." under VJSTER LINK and saves nothing.

**Needs first:** nothing.

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-LNK-1, R-BEH-4, R-I18N-1, R-LANG-8.

**Read first**
- `src/vjster/plugin/standalone.ts` `apply`, `sendStatus`, `sendLanguage`, the `streamDeck.ui.onDidAppear` and `streamDeck.ui.onSendToPlugin` handlers, `hub`, `pages`, `current`.
- `src/vjster/plugin/hub.ts` `Hub.subscribe`, `Hub.view`, `Hub.portInUse`, `Hub.changed` (it runs on every server event, state reports included).
- `com.jbrick2070.vjster.sdPlugin/ui/vjster.js`: the `save-global` click handler, `wordStatus`, `t`.
- `com.jbrick2070.vjster.sdPlugin/en.json` `Localization.pi` (`statusPortInUse`, `saveLink`) and the other 12 `<lang>.json` there.
- `scripts/vjster/make-pi-strings.ts`, `scripts/suite/assemble.ts`.
- `tests/vjster-plugin-e2e.test.ts`, `scripts/vjster/deck-sim.ts` `DeckSim` (`pageAppeared`, `connectExtension`, `toPage`).
- `tests/vjster-pi-language.test.ts` `loadPage`, `globalWrites`, `IDS`.

**Know this first**
- `@elgato/streamdeck` 3.0.3 `ui.sendToPropertyInspector` sends only while a settings page of this plugin is visible, else does nothing. So a status sent with no page open costs nothing but the work to build it.
- `Hub.changed` runs on every state report (up to 20 a second while a dial turns), and `sendStatus` re-sends the language and may probe the port (`probeVjsterPortHolder`). So it is sent again only when one of the fields the page shows changed: port, `portInUse`, browser status, OBS status, whether an OBS page is known.
- `tests/vjster-pi-help.test.ts` pins `async function sendStatus(): Promise<void> {` followed by `sendLanguage();` as its first line.
- The extension's options page already refuses a bad port with `statusBadPort`; the settings page gets its own key, `portOutOfRange`, with the same wording and 48150 written in.
- `vjster.js` is plain ES5-style JavaScript (`var`, `function`); `Number.isInteger` is fine in Stream Deck's page browser.

**Steps**
1. `src/vjster/plugin/standalone.ts`, above `sendStatus`: add `function statusKeyNow(): string { return [current.port, hub.portInUse, hub.view("browser").status, hub.view("obs").status, pages.size > 0].join("|"); }` with the comment "The fields of the settings page's status line, to send it again only when one of them changes." and `let lastStatusKey = "";`.
2. `sendStatus`: after its first line `sendLanguage();`, add `lastStatusKey = statusKeyNow();`.
3. After the `streamDeck.ui.onDidAppear(...)` block: add `hub.subscribe(() => { if (statusKeyNow() !== lastStatusKey) void sendStatus(); });` with the comment "The status line follows the link without being asked (the extension connects while the page is open)."
4. `apply`: after `keepAlive.set(settings.obsAlwaysOn);` add `void sendStatus();` with the comment "A saved port or allow list shows its result once the server has restarted."
5. `com.jbrick2070.vjster.sdPlugin/ui/vjster.js`, `save-global` handler: just before the line `    if (linkShown.port || linkEdited.port) global.port = port >= 1024 && port <= 65535 ? port : 48150;` add
   `    if ((linkShown.port || linkEdited.port) && !(Number.isInteger(port) && port >= 1024 && port <= 65535)) {` / `      var bad = document.getElementById("status");` / `      bad.textContent = t("portOutOfRange");` / `      bad.className = "status bad";` / `      return;` / `    }`
   and shorten that line to `    if (linkShown.port || linkEdited.port) global.port = port;`.
6. The 13 `com.jbrick2070.vjster.sdPlugin/<lang>.json`, `Localization.pi`, after `statusPortInUse`: add `portOutOfRange` with the text from the table below.
7. Run `node --import tsx scripts/vjster/make-pi-strings.ts` (rewrites `com.jbrick2070.vjster.sdPlugin/ui/i18n.js`), then `npm run suite:assemble` (copies `vjster.js`, the language files and the generated strings into the suite plugin). Commit what they wrote.
8. `docs/vjster/TESTING.md`, section 2: add the item after the last one there (at `3018bfb` the last is 2.14, so 2.15): "2.15 **The settings page follows the link.** Close Chrome, open a VJster action's settings (it says waiting for the Chrome extension), then start Chrome with the extension. Expected: the status line turns to connected without closing the page. Then type 80 as the port and press **Save link settings**. Expected: 'Use a whole number from 1024 to 65535; 48150 is the default.' and the port stays as it was. Not run yet."
9. `CHANGELOG.md`, under `### VJster fixes` `#### Fixed`: append `- VJster settings page in Stream Deck: the link status updates by itself when the Chrome extension connects or a saved port takes effect, and a port outside 1024 to 65535 is refused with a message instead of being saved as 48150.`

| Language | `portOutOfRange` |
|---|---|
| en | Use a whole number from 1024 to 65535; 48150 is the default. |
| de | Eine ganze Zahl von 1024 bis 65535 verwenden; 48150 ist der Standard. |
| es | Usa un número entero de 1024 a 65535; 48150 es el valor predeterminado. |
| fr | Utilisez un nombre entier de 1024 à 65535 ; 48150 est la valeur par défaut. |
| it | Usa un numero intero da 1024 a 65535; 48150 è il valore predefinito. |
| ja | 1024～65535 の整数を入力してください。デフォルトは 48150 です。 |
| ko | 1024에서 65535 사이의 정수를 사용하세요. 기본값은 48150입니다. |
| nl | Gebruik een geheel getal van 1024 tot 65535; 48150 is de standaardwaarde. |
| pt_BR | Use um número inteiro de 1024 a 65535; 48150 é o padrão. |
| ru | Введите целое число от 1024 до 65535; по умолчанию 48150. |
| tr | 1024 ile 65535 arasında bir tam sayı kullanın; varsayılan değer 48150. |
| zh_CN | 请使用 1024 到 65535 之间的整数；默认值为 48150。 |
| zh_TW | 請使用 1024 到 65535 之間的整數；預設值為 48150。 |

(These are the extension's `statusBadPort` texts with 48150 in place of the placeholder.)

**New:** `statusKeyNow`, `lastStatusKey`, `portOutOfRange`

**Keep as is**
- The flip texts `obsToken: settings.obsToken, log, pages });` in `standalone.ts` and `    if (linkShown.port || linkEdited.port) global.port = ` in `vjster.js` (M-V-94d): each still appears exactly once.
- `sendStatus`'s first line `sendLanguage();` and the payload it sends.
- The 400 ms re-ask after **Save link settings**: harmless now that the plugin also sends on its own.
- The extension's `statusBadPort` and its options page.

**Tests to write**
- `tests/vjster-plugin-e2e.test.ts`, describe "VJster plugin end to end": a new test right after "refuses a turn with an alert while there is no extension", "tells an open settings page when the extension connects, without being asked (B3)": `const statuses = () => sim.toPage.filter((m) => m.event === "status");` `sim.pageAppeared("dial-0");` `await until(() => statuses().length > 0);` expect `statuses().at(-1)?.browser` not to be `"connected"`; `sim.connectExtension(port);` `await until(() => statuses().at(-1)?.browser === "connected");`. Nothing calls `sim.fromPage` in this test. Then, in the next test "shows the playing video once the extension connects", delete its first line `sim.connectExtension(port);` (the new test connected it).
- `tests/vjster-pi-language.test.ts`, describe "the page's writes never lose a key (R-LANG-8)", "refuses a port outside 1024 to 65535 and saves nothing (B9)": `const page = loadPage("en", "pin");` send `page.toPage({ event: "status", port: 50123, browser: "connected", extensionIds: IDS, badIds: 0, obsPage: true, obs: "connected" })`; note `const before = globalWrites(page.sent).length;`; set `page.byId("port").value = "80"` and call `page.byId("save-global").listeners.click[0]({})`. Expect `globalWrites(page.sent).length` to be `before` and `page.byId("status").textContent` to be the en `portOutOfRange` text. Then `"50124"` and click: the last global write has `port: 50124`. The same with `"1500.5"` and `""`: refused.
- Run: `npx vitest run tests/vjster-plugin-e2e.test.ts tests/vjster-pi-language.test.ts tests/vjster-pi-help.test.ts tests/vjster-pi.test.ts tests/vjster-i18n-files.test.ts tests/suite-assemble.test.ts tests/vjster-mutations.test.ts tests/manifest-hygiene.test.ts`, then `node --import tsx scripts/suite/assemble.ts --check` and the three type checks.

**Done when**
- The run line passes and `assemble.ts --check` prints no `differs:` line; both new tests failed before steps 1 to 5 (log it).
- `git grep -c "portOutOfRange" -- "com.jbrick2070.vjster.sdPlugin/*.json"` lists 13 files with 1 each.
- `git grep -n "? port : 48150" -- com.jbrick2070.vjster.sdPlugin/ui/vjster.js io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/vjster.js` finds nothing.

**If something doesn't fit:** ship B9 (steps 5 to 7) and only step 4 of B3 (status after `apply`), and log it.

#### Sprint 5: cleanup (A1, A2, A3, A5, A7, O4, S3)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** nothing new. With no deck running, the extension stops re-setting its toolbar icon on every reconnect attempt (24 to 30 s apart). Turning "Control videos on every site" on or off leaves the script setup to the background worker alone.

**Needs first:** nothing.

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-LNK-1, R-LNK-4, R-TST-1, R-TST-4.

**Read first**
- `vjster-extension/src/worker-core.ts` `showIcon`, the `LinkClient` `onClose` option.
- `vjster-extension/src/settings-view.ts` `onAllSites`, and `worker-core.ts` `applyAllSites` (the worker's own register and unregister on the `ALL_SITES_KEY` change).
- `vjster-extension/src/link-client.ts` `CLOSE_REPLACED`, `nextDelayMs`, `scheduleRetry`; `src/vjster/plugin/link-server.ts` `CLOSE_REPLACED`; `src/vjster/shared/protocol.ts`.
- `src/vjster/plugin/language.ts`, the `JSON.parse(readFileSync(path, "utf8").replace(...))` line.
- `src/vjster/plugin/controllers.ts` `SpeedStepController.render` (`glyph: undefined`).
- `vjster-page/src/page-boot.ts`: the header comment and the comment above `env.replaceAddress(`.
- `tests/vjster-ext-wiring.test.ts`, test "dims the toolbar button while the link is down, lights it when the link is up, and never puts an alert badge on it".

**Know this first**
- Chrome's documentation says extension API calls reset the worker's idle timer. `onClose` runs on every failed attempt, so `setIcon` on each one can keep the worker from ever sleeping with no deck. Setting the icon only when linked or unlinked changes is right whether or not that is so.
- `settings-view.ts` must still ask for the permission inside the click (Chrome's rule), but registering the content scripts is the worker's job: it does it on the storage change, guarded, and on `permissions.onRemoved`.
- The i18n test reads the status keys of `settings-view.ts` from `status("...")` calls and from `? "a" : "b"` pairs: keep `status(removed ? "statusYouTubeOnly" : "statusYouTubeOnlyKept")` in that form.
- `resetRate`, `LinkClient.nextDelayMs` and `Coalescer.flush` are used by tests and stay.

**Steps**
1. O4, `vjster-extension/src/worker-core.ts`: add `let iconShown: boolean | null = null;` above `showIcon` with the comment "The icon set last (linked or not), so a failed reconnect does not call setIcon again." In `showIcon`, first line: `if (iconShown === link.connected) return;`; after the `setIcon` call inside the `try`: `iconShown = link.connected;`.
2. A7, `vjster-extension/src/settings-view.ts` `onAllSites`: on tick, after the permission is granted, only `await chrome.storage.local.set({ [ALL_SITES_KEY]: true });` and `status("statusAllSites");` (delete the `getRegisteredContentScripts`, `unregisterContentScripts` and `registerContentScripts` lines). On untick: `await chrome.storage.local.set({ [ALL_SITES_KEY]: false });` first, then `const removed = await chrome.permissions.remove({ origins: ["<all_urls>"] }).catch(() => false);` and the existing `status(removed ? ...)` line (delete the `unregisterContentScripts` line). Delete `const ids = ALL_SITES_IDS;` and drop `ALL_SITES_IDS` and `ALL_SITES_SCRIPTS` from the import if nothing else in the file uses them. Comment above: "The worker registers and unregisters the all-sites scripts when this setting changes (worker-core.ts applyAllSites)."
3. A2: `src/vjster/shared/protocol.ts`: add `export const CLOSE_REPLACED = 4000;` with the comment `/** WebSocket close code for a browser connection replaced by a newer one (R-LNK-4); also in tourbox/bridge/VjsterLink.cs. */`. Delete `export const CLOSE_REPLACED = 4000;` from `src/vjster/plugin/link-server.ts` and from `vjster-extension/src/link-client.ts`, and import it from the shared protocol in both. In `tests/vjster-ext-link.test.ts`, import `CLOSE_REPLACED` from the shared protocol module (`src/vjster/shared/protocol.ts`) instead of from link-client.
4. A3 comments: "seven" to "eight" in the header comments of `scripts/suite/assemble.ts`, `src/suite/actions.ts` and `src/vjster/plugin/standalone.ts`, in the header comment of `tests/suite-assemble.test.ts`, and in the test titles "knows VJster's seven actions, the same list as src/suite/actions.ts" (`tests/opendeck-upgrade.test.ts`) and "add VJster's seven actions to the manifest under the suite's ids, named VJster first" (`tests/suite-assemble.test.ts`). `vjster-extension/src/hotkeys.ts` header: add `;  Loop clip on or off` to the key line and change "exactly one of the three keys" to "exactly one of the four keys". `vjster-extension/src/link-client.ts` `scheduleRetry`: "Up to 20 % jitter, so many tabs reloading do not reconnect in lockstep." becomes "Up to 20 % jitter, so two copies of the extension (two Chrome profiles) do not retry in step." `nextDelayMs`: "The delay before the next attempt, for tests and the options page." becomes "The delay before the next attempt (read by the tests)."
5. A5, `src/vjster/plugin/language.ts` `readLocalization`: the regex in `.replace(/^<raw BOM>/, "")` becomes `/^﻿/`, so the file holds no raw U+FEFF.
6. A1, `src/vjster/plugin/controllers.ts` `SpeedStepController.render`: delete `glyph: undefined` (the field is optional in `KeyModel`) and the comma before it.
7. S3, `vjster-page/src/page-boot.ts`: the header's "the token leaves the page's address before YouTube's script is added (kept in the history entry's state, so a reload of the stripped address still works)" stays; the comment above `env.replaceAddress(` becomes: "Take the token out of the address before YouTube's script is added: that script puts the page's address in the embed it builds. The token stays in the history entry's state (not part of any address, never written to Storage). That is not hidden from scripts running in this page, YouTube's included (PAGE_CSP allows them); the token only drives this page's speed and play." Code unchanged.
8. `CHANGELOG.md`, under `### VJster fixes`: add `#### Developer notes` with `- Chrome extension: the toolbar icon is set only when the link goes up or down; the options page leaves registering the all-sites scripts to the background worker; one shared close code for a replaced connection; comments brought in line with the code (eight actions, four hotkeys).` No `docs/vjster/TESTING.md` item: nothing here changes what a hand check sees.

**New:** `iconShown`

**Keep as is**
- The flip texts `const path = link.connected ? LINKED_ICONS : UNLINKED_ICONS;` (`worker-core.ts`), `      previous.socket.close(CLOSE_REPLACED, "replaced by a newer connection");` (`link-server.ts`), `      if (closeCode(ev) === CLOSE_REPLACED) this.backoff = MAX_BACKOFF_MS;` (`link-client.ts`), `  env.replaceAddress(withoutToken(env.location.pathname, env.location.search), token === null ? null : { token });` (`page-boot.ts`).
- `tourbox/bridge/VjsterLink.cs` `CloseReplaced` (C#, not shared).
- `resetRate`, `LinkClient.nextDelayMs`, `Coalescer.flush`, `plainIntent`, both `cleanHost` functions.
- The permission request inside the click, and every status message of the options page.

**Tests to write**
- `tests/vjster-ext-wiring.test.ts`, the toolbar test: before `worker.link.stop();` at its end, add: note `const count = icons.length;` after a `sockets.opened.at(-1)!.socket.drop();` (link down), then twice `worker.link.restart(); sockets.opened.at(-1)!.socket.drop();` and expect `icons.length` to still be `count`. Before step 1 it grows by 2.
- Same file, describe "extension settings (R-LNK-1, D-4)", "the options page leaves the all-sites scripts to the worker (A7)": read `vjster-extension/src/settings-view.ts` as text; it does not contain `chrome.scripting`, and it does contain `chrome.permissions.request({ origins: ["<all_urls>"] })` and `[ALL_SITES_KEY]: true`.
- `tests/vjster-language.test.ts`: add a source check that `src/vjster/plugin/language.ts` contains the six characters `﻿` and no U+FEFF character, and that `readLocalization("de", dir)` still reads a `de.json` that starts with a BOM: write `"﻿" + JSON.stringify({ Localization: { a: "b" } })` into a `mkdtempSync(join(tmpdir(), "vjster-bom-"))` folder and expect `{ a: "b" }`.
- Run: `npx vitest run tests/vjster-ext-wiring.test.ts tests/vjster-ext-link.test.ts tests/vjster-ext-i18n.test.ts tests/vjster-language.test.ts tests/vjster-link-server.test.ts tests/opendeck-upgrade.test.ts tests/suite-assemble.test.ts tests/vjster-mutations.test.ts tests/manifest-hygiene.test.ts`, then the three type checks and `npx rollup -c vjster-extension/rollup.config.mjs`.

**Done when**
- The run line passes.
- `git grep -n "CLOSE_REPLACED = 4000" -- src vjster-extension` shows only `src/vjster/shared/protocol.ts`.
- `git grep -n "chrome.scripting" -- vjster-extension/src/settings-view.ts` and `git grep -n "seven" -- scripts/suite/assemble.ts src/suite/actions.ts src/vjster/plugin/standalone.ts` find nothing.

**If something doesn't fit:** keep steps 1, 2, 4 and 5, drop the rest, and log it.

#### Sprint 6: an updated extension takes over open tabs (B4, O2)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** after the extension updates, a video tab that was already open is controlled by the new page script: new buttons and keys work there without reloading the tab. An old page script left in the tab goes quiet.

**Needs first:** nothing. It is the last code card so that a revert leaves the others alone.

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-LNK-3, R-STD-3, R-TST-3.

**Read first**
- `vjster-extension/src/page-wiring.ts` `MARK`, `claimPage`, `listenToBridge`, `postReport`, `PageWindow`.
- `vjster-extension/src/content-main.ts` `start`: `claimPage(window)`, `new Adapter(control, (report) => postReport(win, report), ...)`, `listenToBridge(win, adapter)`.
- `vjster-extension/src/messages.ts` `FROM_PAGE`, `FROM_BRIDGE`, `readPageMessage`, `readBridgeMessage`.
- `vjster-extension/src/bridge-core.ts` `installBridge`, `BridgeOptions`, the window `message` listener; `vjster-extension/src/content-bridge.ts` (`alive`).
- `vjster-extension/src/worker-core.ts` `adoptOpenTabs`.
- `tests/vjster-ext-wiring.test.ts` describe "page boundary (main world)", `fakeWindow`, `fakeRuntime`; `tests/vjster-ext-shadow.test.ts` (regexes over `content-main.ts`).

**Know this first**
- Today the mark is `window.__vjsterAdapter = true`. It holds nothing callable, so an adapter from before this card cannot be told to stop. That is why the two page-message tags change once: a pre-change adapter then neither hears the new bridge nor is heard by it.
- The MAIN world cannot read the extension's version, and R-STD-3 allows no new rollup plugin to write one in. So the rule is "the newest copy on a page speaks for it": each adapter puts an object with `retire()` in the mark and retires the one it finds.
- A second injection of the same version (rare: a page loaded between the install and `adoptOpenTabs`) now leaves two adapters, the older one silent. Its observers keep running until the tab reloads; that cost is accepted.
- `hotkeys.ts` already stops taking keys once `alive()` is false; only the bridge's page listener goes on reading the page after an update.
- `tests/vjster-ext-shadow.test.ts` matches `shadow.querySelectorAll("video")`, `shadow.addEventListener(type, onAnyMedia, true)` and `grown.observe(shadow` in `content-main.ts`: those lines are not touched.

**Steps**
1. `vjster-extension/src/messages.ts`: `FROM_PAGE` becomes `"vjster-page-2"` and `FROM_BRIDGE` `"vjster-bridge-2"`. Comment above them: "Raised once with the adapter handover (page-wiring.ts claimPage): adapters from before it cannot be retired, and these tags keep them out of the conversation. Never use "vjster-page" or "vjster-bridge" again."
2. `vjster-extension/src/page-wiring.ts`: keep `MARK`. Add `export interface PageClaim { readonly current: boolean; }` with the comment "An adapter's hold on its page: false once a newer adapter took the page over." and a file-private `isAdapterMark(value: unknown): value is { retire(): void }` (an object, not null, whose `retire` is a function).
3. `claimPage(win: object): PageClaim`: read `w[MARK]`; if `isAdapterMark` of it, call its `retire()`. Then `let current = true;`, set `w[MARK] = { retire: () => { current = false; } }`, and return `{ get current() { return current; } }`. Doc comment: "The newest adapter on a page speaks for it: it silences the one before it (an update, or the script injected twice). A mark from before this rule (true) is simply replaced."
4. `listenToBridge(win, target, claim?: PageClaim)`: after the line `    if (event.source !== win) return;` add `    if (claim && !claim.current) return;`. `postReport(win, report, claim?: PageClaim)`: first line `if (claim && !claim.current) return;`.
5. `vjster-extension/src/content-main.ts` `start`: replace `// Run once per page, even if the script is injected twice.` and `if (!claimPage(window)) return;` with `// The newest copy on a page speaks for it; an older one goes quiet (page-wiring.ts claimPage).` and `const claim = claimPage(window);`. Pass `claim` as the third argument to `postReport(win, report, claim)` and to `listenToBridge(win, adapter, claim)`.
6. O2, `vjster-extension/src/bridge-core.ts` `BridgeOptions`: add `/** False once this bridge's extension is gone (updated or removed): it stops reading the page. */ alive?(): boolean;`. In the window `message` listener, after `    if (event.source !== win) return;` add `    if (options.alive && !options.alive()) return;`.
7. `vjster-extension/src/content-bridge.ts`: pass `{ alive }` as the third argument of `installBridge(...)`.
8. `tests/vjster-ext-wiring.test.ts`, test "claims a page once": replace it with "a newer adapter silences the one before it (B4)" (below).
9. `docs/vjster/TESTING.md`, section 1, next item (after Sprints 1 to 3, 1.20): "1.20 **Update over an open tab.** With a YouTube video open and linked (1.3), load a newer build of the extension on `chrome://extensions` (Update, or Load unpacked over the same folder) without reloading the tab. Expected: Loop clip from the deck or the `;` key works in that tab at once, and speed steps by one step per notch, not two. Not run yet."
10. `CHANGELOG.md`, under `### VJster fixes` `#### Fixed`: append `- Chrome extension: after an update, video tabs that were already open are taken over by the new version, so new controls work there without reloading the tab.`

**New:** `PageClaim`, `isAdapterMark`, `retire`, `vjster-page-2`, `vjster-bridge-2`, and in the wiring test file the tests "a newer adapter silences the one before it (B4)" and "an orphaned bridge stops reading the page (O2)"

**Keep as is**
- `MARK`'s name, `adoptOpenTabs`, `content-bridge.ts`'s own `__vjsterBridgeAlive` rule.
- The flip texts `    if (event.source !== win) return;` in `page-wiring.ts` and in `bridge-core.ts`, and `  win.addEventListener("pagehide", () => {` (`bridge-core.ts`): each still appears exactly once in its file.
- The WebSocket protocol and the worker's messages: only the window messages between adapter and bridge change tags.
- The three `content-main.ts` lines that `tests/vjster-ext-shadow.test.ts` matches.

**Tests to write**
- `tests/vjster-ext-wiring.test.ts`, describe "page boundary (main world)", "a newer adapter silences the one before it (B4)": `const w = fakeWindow(); const win = w.win as unknown as PageWindow;` `const first = claimPage(w.win); const a: string[] = []; listenToBridge(win, { handle: (i) => a.push(i.type), refresh: () => a.push("refresh") }, first);` then `const second = claimPage(w.win); const b: string[] = []; listenToBridge(win, { handle: (i) => b.push(i.type), refresh: () => b.push("refresh") }, second);`. Fire one bridge intent (`{ source: FROM_BRIDGE, kind: "intent", intent: intent({ type: "transport.toggle" }) }`, `source: w.win`). Expect `a` empty, `b` `["transport.toggle"]`, `first.current` false, `second.current` true. `postReport(win, { kind: "state", state: NO_VIDEO, inReplyTo: null, played: false }, first)` posts nothing; with `second` it posts one. A window whose mark is `true` (`{ __vjsterAdapter: true }`) is claimed with `current` true.
- Same describe, "an orphaned bridge stops reading the page (O2)": `installBridge(w.win as unknown as BridgeWindow, r.runtime as unknown as BridgeRuntime, { alive: () => false })`, fire a page answer `{ source: FROM_PAGE, kind: "state", state: playingState, inReplyTo: "i1", played: true }` from `w.win`: `r.sent` stays empty. With `alive: () => true` it holds one `page-state`.
- `tests/vjster-ext-messages.test.ts`: `expect([FROM_PAGE, FROM_BRIDGE]).toEqual(["vjster-page-2", "vjster-bridge-2"])`, and `readPageMessage({ source: "vjster-page", kind: "state", state: NO_VIDEO, inReplyTo: null, played: false })` and `readBridgeMessage({ source: "vjster-bridge", kind: "refresh" })` are null (the old adapters' tags).
- Run: `npx vitest run tests/vjster-ext-wiring.test.ts tests/vjster-ext-messages.test.ts tests/vjster-ext-hotkeys.test.ts tests/vjster-ext-shadow.test.ts tests/vjster-plugin-e2e.test.ts tests/vjster-mutations.test.ts`, then the three type checks and `npx rollup -c vjster-extension/rollup.config.mjs`.

**Done when**
- The run line passes.
- `git grep -n "claimPage(window)" -- vjster-extension/src/content-main.ts` shows `const claim = claimPage(window);` and no `return`.
- `git grep -n '"vjster-page"\|"vjster-bridge"' -- vjster-extension/src` finds nothing.

**If something doesn't fit:** do step 1 alone (the tag change) with its message test, and make `claimPage` overwrite a mark that is `true` instead of refusing; log it. Pre-change adapters are then shut out, and later updates need this card again.

#### Sprint 7: REQUIREMENTS.md matches the code (D1 to D5)

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "VJster fix plan, Sprints 1 to 7" and "VJster fix rules, Sprints 1 to 7" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** nothing in the products. The requirements name Loop, the `;` key, the Side Panel, the standby rule and the real answer times.

**Needs first:** Sprints 3 and 6 (step 6 names Sprint 3's `PANEL_ANSWER_MS`; leave that clause out if Sprint 3 was reverted).

**Requirements:** `docs/vjster/REQUIREMENTS.md` R-ID-1, R-INT-1, R-INT-2, R-INT-4, R-KEY-2, R-KEY-3, R-LNK-4.

**Read first**
- `docs/vjster/REQUIREMENTS.md` rows R-ID-1, R-ID-2, R-INT-1, R-INT-2, R-INT-4, R-LNK-4, R-KEY-2, R-KEY-3.
- `src/vjster/shared/protocol.ts` `INTENT_TYPES`, `CAPABILITIES`, the `loopVideo`/`loopA`/`loopB` fields.
- `vjster-extension/src/hotkeys.ts` `KEY_LOOP` and the physical-key table; `vjster-extension/manifest.json` (`sidePanel`, `side_panel`); `src/vjster/plugin/link-server.ts` (`standby`, `409 Conflict`); `vjster-page/src/settle.ts` `SETTLE_MS`; `src/vjster/plugin/controllers.ts` `PENDING_MS`.

**Know this first**
- R-TGT-1 does not change: the owner decided a muted video keeps counting as playing (B2, D6).
- `tests/help-home.test.ts` fails on "7 VJster" or "seven VJster" in docs.
- Edit only the rows named. Keep each row one table line.

**Steps**
1. R-ID-1: after "They talk over a loopback WebSocket on this machine only." add: "The extension also has its own controls in a Chrome Side Panel (`sidePanel` permission): they reach the current tab through the extension's worker, also while the link is down, and show that tab's state."
2. R-ID-2: "Pin Tab and Play / Pause" becomes "Pin Tab, Play / Pause and Loop".
3. R-INT-1: after `transport.toggle`, add `` `loop.video`, `loop.ab`, `loop.clear`, ``.
4. R-INT-2: after `pinned (...)` add "and the loop state `loopVideo` (false when absent), `loopA` and `loopB` (seconds, or null)"; the capabilities list becomes (`speed`, `quality`, `transport`, `loop`).
5. R-KEY-2: after "`\` (back to 1x)" add "and `;` (Loop clip on or off, `loop.video`)"; the physical keys list adds `Semicolon` for `;`; "the reset key acts once per press" becomes "the reset and loop keys act once per press".
6. R-INT-4 becomes: "Every intent is answered, by a state report or by an error, so the deck can show the real result (R-BEH-4). The deck stops waiting after `PENDING_MS` (1500 ms, `src/vjster/plugin/controllers.ts`); a Side Panel request gets an error after `PANEL_ANSWER_MS` (2000 ms, `vjster-extension/src/router.ts`); the OBS page answers once its player has settled (`SETTLE_MS`, 300 ms, `vjster-page/src/settle.ts`)."
7. R-KEY-3: "exactly one of the three keys (R-KEY-2)" becomes "exactly one of the four keys (R-KEY-2)", and "exactly `[`, `]` or `\`" becomes "exactly `[`, `]`, `\` or `;`".
8. R-LNK-4: append: "A client that a newer one replaced asks again with `standby=1` (only if nobody holds this target); while the target is held, the server answers that request with HTTP 409 and no WebSocket (`src/vjster/plugin/link-server.ts`, `tourbox/bridge/VjsterLink.cs`). After an update, the newest page script in a tab takes over from the one before it (`vjster-extension/src/page-wiring.ts` `claimPage`)."
9. `CHANGELOG.md`, under `### VJster fixes` `#### Developer notes` (Sprint 5 made it; make it if Sprint 5 was reverted): append `- docs/vjster/REQUIREMENTS.md now describes Loop, the ; hotkey, the Side Panel, the standby rule and the answer times.`

**New:** nothing.

**Keep as is**
- R-TGT-1 and every row not named in the steps.
- The Status line at the top of REQUIREMENTS.md and PLAN.md.

**Tests to write**
- None new; the docs tests must pass. Run: `npx vitest run tests/help-home.test.ts tests/manifest-hygiene.test.ts`, then `npm test`.

**Done when**
- The run line passes.
- `git grep -n "loop.video" -- docs/vjster/REQUIREMENTS.md` shows R-INT-1; `git grep -n "standby=1" -- docs/vjster/REQUIREMENTS.md` shows R-LNK-4; `git grep -n "three keys" -- docs/vjster/REQUIREMENTS.md` finds nothing.

**If something doesn't fit:** edit what fits, list the rows left in the log.

## Part 2: update check and version numbers, Sprints 8 to 13

Written 2026-12-18 from the code at commit `3018bfb` (main, "Merge pull request #104 from jbrick2070/feat/vjster-store-all-sites", which also holds PR 113) and the agreed design (DESIGN.md in the kit, agy's review folded in). Where the code says something other than DESIGN.md or the brief, the cards follow the code. These are the differences:

- **Companion strings land with S10, not S12.** `tourbox/macos/panel/make-strings.cjs` `catalog()` throws when a `tourbox/panel/PanelText.cs` key is missing from any `tourbox/panel/PanelExtraText.cs` language, and `tests/companion-suite-link.test.ts` and `tests/companion-mac-strings.test.ts` call it on import. So S10 adds its three keys in all 13 languages and regenerates `tourbox/macos/panel/PanelStrings.swift` in the same commit. S11 reuses them. S12 is the docs and the last pins.
- **No exit handling in the plugin (design review change 5, checked).** `@elgato/streamdeck` 3.0.3 keeps its WebSocket private (no close event, no `connection` export), and none is needed. The Fadester half runs as a child of `src/suite/launcher.ts`: its `end` calls `link.process?.kill()` for every child when Stream Deck's socket closes, and every child is started with `WATCHDOG` from `src/suite/launch-args.ts`, which exits within 2 s once the launcher's process is gone. The only `SIGTERM` and `SIGINT` listeners in `src/` are the launcher's own (the two lines after `host.on("error", end)` in `launcher.ts`). A request in flight ends with the process; otherwise the 15 s limit and the switch abort it.
- **A failed check costs an hour, not a day (design review change 1).** When no HTTP status came back (name lookup, connect, TLS, timeout), the last-check time is rewritten to `now - 86400 + 3600`. Any HTTP status keeps the full day. S8, S10 and S11 each test it.
- **No separate 10 s connect limit in Node.** Node's own `fetch` has no per-request connect option unless undici is imported, which would be a new dependency. S8 sets one 15 s limit for the whole request.
- **Windows footer.** DESIGN asks for an auto-height footer. `PanelWindow.Test` pins `mainGrid.RowStyles[4].Height` at 128 and 168, so S10 changes those checks. If AutoSize does not give the footer its height in all 13 languages, the smaller version keeps a fixed height and adds a fixed amount.
- **Version raises.** DESIGN, "Not in these sprints", leaves version raises to the next release. The owner has since asked agy to do them: Sprint 13 raises the numbers on this branch. Tags, releases and Store submissions stay outside the sprints.
- **CI.** `streamdeck-cross-platform.yml`, `tourbox-windows.yml` and `tourbox-macos.yml` run on a push to `main`, on a pull request to `main` and on `workflow_dispatch`. They do not run on a push to `feat/update-check`. Each round therefore starts them by hand (see the plan).
- **No CI build of the Mac store edition.** No workflow runs `build.sh --store`, so `-DFADESTER_STORE` is pinned by a source test (S11), not by a green build.
- **Windows line in the footer, not "above `suiteLink`".** DESIGN puts the Windows line in the footer and also "above `suiteLink`", but `suiteLink` sits on the Setup page, not in the footer (`PanelWindow` constructor). S10 follows DESIGN's first half: the line goes in the footer, under the sign-in note. That leaves the Setup page, and the test that `suiteLink` comes first there, untouched.

### Update check plan, Sprints 8 to 13 (agreed 2026-12-18)

**What the owner wants**
- Fadester for OBS (including Marketplace installs) and Fadester Companion outside the stores check GitHub once a day for a newer version. The check is on by default, and a switch turns it off.
- The Microsoft Store and Mac App Store editions of the Companion never send the request and never show the switch.
- One quiet line when a newer version is known: "Fadester for OBS 1.9.0 is out. Download". Nothing at all in every other case.
- The link always opens the fixed release page, never a URL from the reply.

**Nobody has built this.** The cards come from reading the code at commit `3018bfb`. Nothing in them has been compiled or run. You write the code and the tests.

**Who does what**
- agy (Gemini 4 Neon, in Antigravity) leads. It writes the code and the tests from the cards and commits, one card per commit, on branch `feat/update-check`. That branch is cut after the VJster fix pull request (Sprints 1 to 7, branch `fix/vjster-review`) is merged, with `git fetch origin` then `git switch -c feat/update-check --no-track origin/main`. If it is not merged when Sprint 7 is done, cut it from the tip of `fix/vjster-review` instead (`git switch -c feat/update-check --no-track origin/fix/vjster-review`): both branches add to the same `## Unreleased` heading of `CHANGELOG.md`, so they must not start apart. It pushes that branch after each round that passed its reviews and checks, opens one pull request to `main` as a draft after Round 6, and marks it ready after Round 7 (step 7). It never merges: Claude (Opus) merges green pull requests. It reads this kit from GitHub main, in the update-kit folder, by relative paths.
- Review before every commit but a log commit: "Run rules for every card, Sprints 1 to 14" (The review), against `REQUIREMENTS.md`. Reports go to update-kit/reviews/S8.md to S13.md, in the card's commit.
- CI: the workflows do not run by themselves on a push to this branch, so after every round's push agy starts them by hand (step 6) and watches them; they run again by themselves on the pull request at the end. Never push a commit that failed its review or its check, and never merge red.
- Limits: no force push, no `--no-verify`, no history rewrite, no tag, no release, no Store or Chrome Web Store submission, no Mac signing. Sprints 8 to 12 raise no version number and never touch the store listings (`tourbox/store/LISTING.md`, `tourbox/store/LISTING-translations.md`, `tourbox/macos/panel/store/LISTING.md`). Sprint 13 raises exactly the numbers and changes exactly the store-listing lines its steps name. Never claim anything was tried by a person in OBS, in Stream Deck, or on a Mac or PC.
- After the merge, Claude (Opus) and the owner do the release; Part 3's "Who does what" says who does which part. Claude tags and publishes; the owner signs the Mac dmg and submits to the Stores.

**Rounds.** In this order.
- Round 4: Sprints 8 and 9, Fadester for OBS. Its settings pages show "Fadester for OBS 1.9.0 is out. Download" when GitHub has a newer release, with a switch to turn the check off.
- Round 5: Sprints 10 and 11, Fadester Companion outside the stores. The Windows and Mac windows show the same line in their footer, with their own switch. The store editions show neither.
- Round 6: Sprint 12, the words: requirements, privacy page, START-HERE, README, changelog.
- Round 7: Sprint 13, the version numbers of the next Suite release (1.9.0), the release-notes draft and the Store texts, while the pull request is a draft.

**Before Sprint 8:** on `feat/update-check` as it stands once cut (from `origin/main` if the VJster pull request is merged, else from the tip of `origin/fix/vjster-review`, see Who does what), run `npx tsc --noEmit`, `npm test` and `npm run test:mutation`, and log what already fails, in one line `NOTE <UTC time> baseline Part 2: <what fails, or nothing; the Mutation survived! id, if any>`. Those failures are not yours to chase. (`tests/demo-kit-media.test.ts` needs Python with numpy and Pillow and ffmpeg; without them its encode tests skip.)

**One round, step by step**
1. Note the commit you start from. That is `<base>`. `git status --short` prints nothing outside update-kit/ (after a stop, see "Resuming" in the run rules). Append the RUNNING line.
2. Do the cards in order. Each card gets its own commit (run rules, kind 1) with its code, its tests, its CHANGELOG line, its `TESTING.md` item when the card has that step (Sprint 8 has none: it shows nothing on screen, and Sprint 9's item N.1 tries it), and its review report.
3. Before each commit but a log commit, run the review on the staged diff (run rules, "The review").
4. Run the check for this round (see Testing).
5. Write the round's line in update-kit/RUN-LOG.md (run rules, "The log"; not the changelog: users read that) and commit it as a log commit.
6. Push: `git push origin feat/update-check`. Then start CI on the branch: Round 4 `gh workflow run streamdeck-cross-platform.yml --ref feat/update-check`; Round 5 also `gh workflow run tourbox-windows.yml --ref feat/update-check` and `gh workflow run tourbox-macos.yml --ref feat/update-check`; Round 6 all three; Round 7 all three and `gh workflow run suite-installer.yml --ref feat/update-check` (with no `release_tag` it builds and tests Suite Setup and attaches nothing). Follow "Pushing" in the run rules (the hygiene test before the push, the checks after it, watching the runs). A red run: "Red CI" in the run rules.
7. After Round 6: `gh pr create --draft --base main --head feat/update-check --title "Update check: Fadester for OBS and Fadester Companion (outside the stores), and the 1.9.0 numbers"`. After Round 7 is passed, pushed and green, watch the pull request's checks with the bounded block (run rules, "Pushing", step 5); when they are green, `gh pr ready <number>`, with the number from `gh pr list --head feat/update-check --json number`, and stop: Claude merges. Nothing goes live: no tag, no release.

**If a step doesn't fit the code,** the card's "Done when" still decides. Reach it the smallest way and log what you did differently.

**If a card is blocked,** try its "If something doesn't fit" version first. That counts as finished. If that fails too, undo its commit with a revert commit (run rules, kind 3), log `BLOCKED Sprint <N>: <reason>`, and finish the round with the rest. S9 needs S8. S10 and S11 need nothing from Round 4. S11 needs S10's strings. S12 needs S8 to S11 (it describes them). S13 needs no card; it leaves out the words of a reverted one. If a round still fails its review or its check, push nothing.

**At the next release, not in these sprints.** S9 changes the plugin's 13 locale files and S10 and S11 change `tourbox/`. By `PUBLISHING.md` (the Companion row of its version table), both force a Companion version raise at the next release: `components.companion.version` in `installer/components.json` and `CFBundleShortVersionString` in `tourbox/macos/panel/Info.plist`. They also need new Store "What's new" texts in 13 languages. Sprints 8 to 12 raise nothing: Sprint 13 does.

**What nobody has tested yet.** The check against the real GitHub, a real Stream Deck or OpenDeck, a real Marketplace install, the Microsoft Store and Mac App Store builds, and any Mac or PC by hand. Never write in a log, a card or the docs that it works there.

### Update check rules, Sprints 8 to 13

For these sprints, the owner has agreed that the plan above and these rules win over `REQUIREMENTS.md` R-STD-1 on these points only:
- R-STD-1's "stop for operator approval before writing any code": the approved cards are that approval.
- R-STD-1's "one push attempt per cycle to main": agy pushes `feat/update-check` once per passed round, plus one push per CI fix commit (run rules, "Red CI"), never to `main`. "Verify HEAD == origin/main" becomes HEAD equals `origin/feat/update-check` (run rules, "Pushing").
- R-STD-1's "Plan first (REQUIREMENTS.md, PLAN.md, README.md), commit, push once": the approved kit on `main` is the plan. `REQUIREMENTS.md` R-ID-6 and `README.md` get their sentences in Sprint 12; `PLAN.md` is not touched.
- R-ID-6's "zero cloud services" until Sprint 12 writes its one exception: the once-a-day check of DESIGN.md is that exception, agreed by the owner; nothing else may reach the network.
- R-STD-1's push-failure PowerShell block: met by the block in update-kit/NEEDS-OWNER.md (run rules, "Pushing", step 6).

Everything about safety, saved settings formats, licences and git history still applies in full: UTF-8 without BOM, no 0-byte file, the SPDX line in every new TypeScript, JavaScript, CSS and HTML file (`tests/manifest-hygiene.test.ts`), and never the banned placeholder word (write "fake" or "stub").

**Building**
1. One card, one commit. If the code no longer matches a step, log what differs and do the smallest version that still gives the visible result.
2. No test talks to the internet. Every request goes through a seam (an injected fetcher, or a function the self-test calls with a fake reply).
3. Never change: the stored settings keys that exist (`host`, `port`, `password`, `pressToOpenObs`, `language`), Fadester Companion's config.json (Windows) and panel-config.json (Mac) formats, the store entitlements, the CI workflows, the store listings, any version number. If a card seems to need one, the card is blocked. Sprint 13 is the one exception: it changes exactly the version numbers and store-listing lines its steps name.
4. Generated files are made by their script, never by hand: `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js` by `node --import tsx scripts/generate-ui-i18n.ts`; the 13 `<lang>.json` files at the plugin root are normalized by `npm run suite:assemble`; `tourbox/macos/panel/PanelStrings.swift` by `node tourbox/macos/panel/make-strings.cjs`.
5. The Windows panel is compiled by the .NET Framework 4 `csc` (C# 5): no `?.`, no `$"..."`, no `nameof`, no `out var`, no `=>` members, no property initializers.

**Testing**
1. For a bug fix, write the card's test first and see it fail. Then make the change and see it pass. (These cards are new features. Each one names its new tests.)
2. After each card: `npx tsc --noEmit` and the card's own tests (its "Run:" line).
3. Round check: `npx tsc --noEmit`, `npm test`, `node --import tsx scripts/suite/assemble.ts --check`, `node --import tsx scripts/help/build-help.ts --check`, `node tourbox/macos/panel/make-strings.cjs --check`. Round 5 also: `powershell -File tourbox/build.ps1 -OutDir $env:TEMP\fc-build` (builds the panel and runs `Fadester Companion.exe --self-test`). Round 7 also: `npm run build`, `npm run validate`, `node scripts/release-component-versions.mjs` (Sprint 13, step 16), and `powershell -File tourbox/build.ps1 -OutDir $env:TEMP\fc-build` (the Companion's number changes; it runs the panel's `--self-test`). Round 4 also: `npm run test:mutation`, judged by Sprint 8's rule: it prints `[KILLED] M-UC.1` and `[KILLED] M-UC.2` and ends with `All <n> mutations killed` or stops at the same `Mutation survived!` id as the run in "Before Sprint 8" (the demo-kit `M-K1.*` entries survive where Python, numpy, Pillow or ffmpeg is missing). Anything else fails the round.
4. A test that fails only under the full `npm test` may be rerun once, alone, with nothing else running. Log its name. If it fails again, it is real: fix it.
5. If a review fix changes code, rerun that card's tests.

**Never skip:** the type check, the generated-file checks (`io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js`, `assemble.ts --check`, `make-strings.cjs --check`), the Windows panel `--self-test`, and the review before each commit.

#### Sprint 8: the once-a-day check inside Fadester for OBS

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Update check plan, Sprints 8 to 13" and "Update check rules, Sprints 8 to 13" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** nothing yet on screen. Once a day the plugin asks GitHub for the number of its newest release and keeps it in the plugin's settings. Sprint 9 shows it.

**Needs first:** nothing.

**Requirements:** `REQUIREMENTS.md` R-ID-6, R-LANG-8, R-TST-1, R-TST-2.

**Read first**
- `src/plugin.ts`: where the settings store, the bridges, `onLateRead`, `onDidReceiveGlobalSettings`, `onDidAppear`, `onSendToPlugin` and `streamDeck.connect` are wired.
- `src/settings/global-store.ts` `GlobalSettingsStore`: `patch`, `snapshot`, `isKnown`, `start`, `onLateRead`, `replace`. A save before the object is known is held, never written alone.
- `src/settings/press-to-open-setting.ts` `PressToOpenSettingController`: the pattern for a page switch message.
- `src/types/settings.ts` `FadesterGlobalSettings`, `pressToOpenObsSetting`: "missing means on".
- `src/pi/plugin-version.ts` `pluginVersion`, `displayVersion`: the own version, "" in tests.
- `scripts/run-mutation-checks.ts` `MUTATIONS`: R-TST-2 wants a mutation check per step.

**Know this first**
- The store's object is all of Stream Deck's global settings. In the suite, `src/suite/mux.ts` keeps Fadester's keys at the top, so new top-level keys pass through unchanged.
- `start()` may return before the stored object is known (5 s limit). Until `isKnown()` is true, `snapshot()` holds defaults, so a stored "off" could be missed: no check may start then. `replace()` (settings Stream Deck sent) makes it known without calling `onLateRead`.
- No exit handling: `src/suite/launcher.ts` `end` kills the child (`link.process?.kill()`), and `WATCHDOG` (`src/suite/launch-args.ts`) ends a child whose launcher is gone. A request in flight ends with the process. Add no `process.on` or `process.once` to `src/plugin.ts`.
- DESIGN, "When it asks": the last-check time is written when a request starts. When no HTTP status came back at all, it is rewritten to `now - 86400 + 3600`, so a check that fires at sign-in before the network is up asks again an hour later. Any HTTP status, 403 and 429 included, keeps the full day.
- Tags here are `vx.y.z` (DESIGN, "Facts"). `/releases/latest` never returns drafts or prereleases.
- Keep `src/update/update-check.ts` free of `@elgato/streamdeck` imports, as `src/settings/global-store.ts` is, so tests load it without the SDK.

**Steps**
1. `src/types/settings.ts` `FadesterGlobalSettings`: add three optional keys, each with a one-line comment: `updateCheck?: boolean` (missing means on), `updateLastCheck?: number` (Unix seconds, UTC, when the last request started), `updateLatestSeen?: string` (the newest version read, `x.y.z`).
2. `src/types/settings.ts`: add `export function updateCheckSetting(settings: FadesterGlobalSettings | undefined): boolean`, returning `settings?.updateCheck !== false` (the same shape as `pressToOpenObsSetting`).
3. Create `src/update/update-check.ts` with the SPDX line and these constants: `UPDATE_API_URL = "https://api.github.com/repos/jbrick2070/streamdeck-fadester/releases/latest"`, `UPDATE_PAGE_URL = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest"`, `UPDATE_INTERVAL_SECONDS = 86400`, `UPDATE_REPLY_LIMIT_BYTES = 262144`, `UPDATE_REQUEST_LIMIT_MS = 15000`, `UPDATE_RETRY_SECONDS = 3600`. Also `export class UpdateNoStatusError extends Error`, whose constructor takes a message and sets `this.name = "UpdateNoStatusError"`: the error for a request that got no HTTP status.
4. Same file: `export function parseReleaseVersion(text: unknown): [number, number, number] | null`. It accepts a string `x.y.z` or `vx.y.z`: exactly three parts of decimal digits, no leading zero unless the part is exactly `0`, each part at most 65535. Anything else returns null: `1.9`, `1.9.0.1`, `1.9.0-rc1`, `v`, `""`, `01.2.3`, `1.65536.0`, spaces, non-strings.
5. Same file: `export function isNewerRelease(latest: string, own: string): boolean`. It is true only when both parse and `latest` is greater, compared part by part in order.
6. Same file: `export function releaseTagVersion(reply: unknown): string | null`. It reads only `reply.tag_name` from a plain object and returns the parsed version joined as `x.y.z` (no `v`), else null.
7. Same file: `export function updateCheckDue(nowSeconds: number, lastCheck: unknown): boolean`. A `lastCheck` that is not a finite number counts as 0. The body's return line is exactly `return nowSeconds < last || nowSeconds - last >= UPDATE_INTERVAL_SECONDS;` (the mutation check in step 14 targets this text).
8. Same file: `export type UpdateFetch = (url: string, init: RequestInit) => Promise<Response>;` and `export async function fetchLatestRelease(fetcher: UpdateFetch, ownVersion: string, signal: AbortSignal): Promise<string>`.
   - Its first line is `signal.throwIfAborted();`.
   - It calls `fetcher(UPDATE_API_URL, { method: "GET", redirect: "manual", headers: { "User-Agent": "streamdeck-fadester/" + (ownVersion || "0.0.0"), Accept: "application/vnd.github+json" }, signal: AbortSignal.any([signal, AbortSignal.timeout(UPDATE_REQUEST_LIMIT_MS)]) })`. No cookie header, no query string, nothing else. (`AbortSignal.any`, `RequestInit` and `Response` come from `@types/node` 24 with `lib: ES2022`; the plugin runs on Node 24.)
   - That `fetcher(...)` call sits in its own `try`. When it rejects (name lookup, connect, TLS, or the 15 s limit before any reply), throw `new UpdateNoStatusError(String(error))`: no HTTP status came back. Every error after `fetcher` resolved, below, stays a plain `Error`: a status came back.
   - The status check is exactly `if (response.status !== 200) throw new Error("HTTP " + response.status);`. A 3xx (the manual redirect), 403 and 429 all throw.
   - `Content-Length`: read `response.headers.get("content-length")`. Only a value of digits alone (`/^\d+$/`) counts; when its number is above `UPDATE_REPLY_LIMIT_BYTES`, throw `reply too large` before the body is read. Any other value (missing, empty, negative, not a number, a list such as `10, 10`) is ignored, and the byte count while reading is the limit that holds.
   - A null `response.body` throws `no body`.
   - Read `response.body` with `getReader()`, adding up `value.byteLength`. Past `UPDATE_REPLY_LIMIT_BYTES`, call `reader.cancel()` and throw `reply too large`.
   - Decode as UTF-8, run `JSON.parse`, then `releaseTagVersion`. Null throws `no version in the reply`. Return the version.
9. Same file: `export interface UpdatePageState { enabled: boolean; latest: string }` and `export interface UpdateCheckerOptions`:
   - `store: Pick<GlobalSettingsStore, "patch" | "snapshot" | "isKnown">`
   - `ownVersion(): string`
   - `fetchLatest(signal: AbortSignal): Promise<string>`
   - `nowSeconds(): number`
   - `changed(): void` (broadcast both page families)
   - `log(message: string): void`
10. Same file: `export class UpdateChecker` with the members below and a private field `updateRequest: AbortController | null` for the request in flight.
    - `maybeCheck(): void`. It returns at once when `!store.isKnown()`, when `updateCheckSetting(snapshot)` is false, when a request is in flight (the controller is set), or when `!updateCheckDue(nowSeconds(), snapshot.updateLastCheck)`. Otherwise it starts one request:
      - Before anything is awaited, it creates the `AbortController` and stores it, so a second call during the writes below sees a request in flight and returns.
      - Then it awaits `store.patch({ updateLastCheck: now })`. A refused write is held by the store; catch it and carry on.
      - Then, if `controller.signal.aborted` (the switch went off while the write waited in the store's queue), it stops here: no request.
      - Then it awaits `fetchLatest(controller.signal)`.
      - On success, when not aborted and the switch is still on: if the version differs from `snapshot().updateLatestSeen`, it awaits `store.patch({ updateLatestSeen: latest })` (catching a refusal). Then it calls `changed()`.
      - On failure, when not aborted: it calls `log("update check failed: " + message)` once. When the error is an `UpdateNoStatusError`, it also awaits `store.patch({ updateLastCheck: now - UPDATE_INTERVAL_SECONDS + UPDATE_RETRY_SECONDS })` (catching a refusal), so the next moment at least an hour later asks again. Any other error keeps `now`.
      - In `finally` it clears the field only if it still holds this request's controller (`if (this.updateRequest === controller) this.updateRequest = null;`, with `updateRequest` the private field), so an older request never clears a newer one.
    - `idle(): Promise<void>`: resolves when no request is in flight (for tests).
    - `pageState(): UpdatePageState`: `enabled = updateCheckSetting(snapshot)`. `latest` is `snapshot.updateLatestSeen` when it is a string, `enabled` is true and `isNewerRelease(seen, ownVersion())`, else `""`. Recomputed on every call, so a newer own version hides the line at once.
    - `handleMessage(payload: { event?: string; enabled?: unknown } | undefined): Promise<boolean>`: false for any event but `"setUpdateCheck"`. A non-boolean `enabled` calls `changed()` and returns true. Otherwise, when `enabled` is false, it first aborts the request in flight and sets the field to null, before anything is awaited: `store.patch` waits in the store's queue, and a request must not start meanwhile. Then it patches `{ updateCheck: enabled }` (catching a refusal and logging `update setting not saved`). Then it calls `changed()`. When `enabled` is true it calls `maybeCheck()`. It returns true.
11. `src/plugin.ts`, after `pressToOpenSetting`: create `const updates = new UpdateChecker({ store: settingsStore, ownVersion: pluginVersion, fetchLatest: (signal) => fetchLatestRelease(fetch, pluginVersion(), signal), nowSeconds: () => Math.floor(Date.now() / 1000), changed() { bridge.broadcast(); directBridge.broadcast(); }, log: (message) => streamDeck.logger.info(message) })`.
12. `src/plugin.ts`: call `updates.maybeCheck()` in four places:
    - in `settingsStore.onLateRead`, after `pressToOpenObs.settingsChanged()`;
    - in `streamDeck.settings.onDidReceiveGlobalSettings`, after `pressToOpenObs.settingsChanged()`;
    - in `streamDeck.ui.onDidAppear`, before the two broadcasts;
    - at the end of the `streamDeck.connect().then(...)` callback.
13. `src/plugin.ts` `streamDeck.ui.onSendToPlugin`: after the `pressToOpenSetting.handleMessage` line, add `if (await updates.handleMessage(payload)) { return; }`.
14. `scripts/run-mutation-checks.ts` `MUTATIONS`: insert two entries as the first two of the array, before `M-3.1`. `main` runs the list in order and throws at the first mutation that survives, so entries at the end would never run on a machine where an older one survives (the demo-kit `M-K1.*` entries need Python, numpy, Pillow and ffmpeg). Each entry has all seven fields of `MutationCheck` (`id`, `step`, `description`, `filePath`, `target`, `mutated`, `testFile`; `description` is required). Both have `filePath: resolve(ROOT, "src/update/update-check.ts")` and `testFile: "tests/update-check.test.ts"`. The ids are new; `tests/vjster-mutations.test.ts` reads only VJster's own list.
    - `id: "M-UC.1"`, step "Update check: any reply but 200 is an error", description "Treat only 4xx and 5xx as errors and verify that a 302 with a valid body is still refused", target `if (response.status !== 200) throw new Error("HTTP " + response.status);`, mutated `if (response.status >= 400) throw new Error("HTTP " + response.status);`.
    - `id: "M-UC.2"`, step "Update check: a clock set back asks again", description "Drop the clock-set-back rule and verify that a last check in the future still asks", target `return nowSeconds < last || nowSeconds - last >= UPDATE_INTERVAL_SECONDS;`, mutated `return nowSeconds - last >= UPDATE_INTERVAL_SECONDS;`.
15. `CHANGELOG.md`, at the end of `## Unreleased` (after `### VJster Chrome extension 1.8.1` and Part 1's `### VJster fixes`): add `### Fadester for OBS`, `#### Added`, and the line `- Once a day, Fadester for OBS asks GitHub for the number of its newest release (on by default; nothing else is sent). The settings pages show it from the next change on.`

**New:** `src/update/update-check.ts`, `tests/update-check.test.ts`, `updateCheck`, `updateLastCheck`, `updateLatestSeen`, `updateCheckSetting`, `UPDATE_API_URL`, `UPDATE_PAGE_URL`, `UPDATE_INTERVAL_SECONDS`, `UPDATE_REPLY_LIMIT_BYTES`, `UPDATE_REQUEST_LIMIT_MS`, `UPDATE_RETRY_SECONDS`, `UpdateNoStatusError`, `parseReleaseVersion`, `isNewerRelease`, `releaseTagVersion`, `updateCheckDue`, `UpdateFetch`, `fetchLatestRelease`, `UpdatePageState`, `UpdateCheckerOptions`, `UpdateChecker`, `updateRequest`, `maybeCheck`, `fetchLatest`, `nowSeconds`, `setUpdateCheck`, `M-UC.1`, `M-UC.2`

**Keep as is**
- `GlobalSettingsStore` itself, `connectionChange` and `connectionSaver`: a connection save patches only host, port and password, and `patch` merges, so the update keys stay as stored.
- `pressToOpenObs` wiring and its order in each handler: the update calls go after it.
- `src/suite/launcher.ts`, `src/suite/launch-args.ts` and `src/suite/mux.ts`: the child's exit stays the launcher's business (the kill and `WATCHDOG`).
- No timer of any kind for the check: only the four moments in step 12 and the switch turned on (step 10).

**Tests to write**
- `tests/update-check.test.ts` (SPDX line; imports only from `src/update/update-check.ts`, `src/settings/global-store.ts` and `src/types/settings.ts`):
  - `parseReleaseVersion` and `isNewerRelease`: `1.9.0 < 1.10.0`; `1.9.0` equals `v1.9.0` (not newer either way); `2.0.0 > 1.99.99`; null for `1.9`, `1.9.0.1`, `1.9.0-rc1`, `v`, `""`, `01.2.3`, `1.65536.0`, `42`, `undefined`.
  - `releaseTagVersion`: `{ tag_name: "v1.9.0" }` gives `"1.9.0"`; `{ tag_name: "1.9.0-rc1" }`, `{}`, `null` and `[]` give null.
  - `updateCheckDue`: (100000, 100000 - 86399) false; (100000, 100000 - 86400) true; (100000, 200000) true (clock set back); (100000, undefined) true; (100000, "x") true.
  - `fetchLatestRelease` with a fake fetcher that records `url` and `init`: it was called with `UPDATE_API_URL`, `redirect: "manual"`, `User-Agent` `streamdeck-fadester/1.8.5`, `Accept: application/vnd.github+json`, and no `Cookie` header. 200 with `{"tag_name":"v1.9.0"}` resolves `"1.9.0"`. These reject: 302, 403 and 429, each with the valid body `{"tag_name":"v9.9.9"}` (so only the status check can reject them, which is what kills M-UC.1); a 200 with a body of `{"tag_name":`; a body of 262145 bytes; `Content-Length: 300000` (the fake body throws if read); and resolves `"1.9.0"` for a valid small body with `Content-Length: abc` and with `Content-Length: -5`; a null body; and a signal already aborted (the fake fetcher must not be called). A fake fetcher that rejects with `new TypeError("fetch failed")` makes it reject with an `UpdateNoStatusError`; the 403 case rejects with an error that is not one.
  - `UpdateChecker` on a real `GlobalSettingsStore` (fake port, `readTimeoutMs` 10, `start()` awaited), with a fake `fetchLatest` counting calls, `nowSeconds` 1_000_000 and own version `1.8.5`:
    - `updateCheck: false` stored: `maybeCheck()` makes no call.
    - `updateLastCheck: 1_000_000 - 3600`: no call.
    - `updateLastCheck: 2_000_000` (clock set back): one call.
    - Reply `1.9.0`: `pageState()` is `{ enabled: true, latest: "1.9.0" }`, `changed` called once, the port's last write has `updateLatestSeen: "1.9.0"` and `updateLastCheck: 1_000_000`.
    - Reply `1.8.5` or `1.8.0`: `latest` is `""`.
    - A `fetchLatest` rejecting with `new Error("HTTP 403")`: `latest` `""`, `log` called once with a line starting `update check failed:`, the port's last write has `updateLastCheck: 1_000_000`, nothing thrown.
    - A `fetchLatest` rejecting with `new UpdateNoStatusError("fetch failed")`: the port's last write has `updateLastCheck: 917_200` (1_000_000 - 86400 + 3600). A new checker on those settings makes no call with `nowSeconds` 1_003_599 and one call with 1_003_600.
    - A new checker on settings holding `updateLatestSeen: "1.9.0"` and a recent `updateLastCheck`: `latest` is `"1.9.0"` with no call (shows after a restart).
    - Own version `1.9.0` with `updateLatestSeen: "1.9.0"`: `latest` is `""`.
    - A start-up read that answers late with `{ updateCheck: false }`: `maybeCheck()` before it makes no call; after it, still none.
    - `handleMessage({ event: "setUpdateCheck", enabled: false })` while a fake request hangs: the signal it got is aborted, `pageState().enabled` is false, `changed` called.
    - Off while the first write waits: hold the port's write open, call `maybeCheck()`, then `handleMessage({ event: "setUpdateCheck", enabled: false })`, then release the write: `fetchLatest` is never called.
    - Off then on at once while a fake request hangs: the first signal is aborted; after the first request's promise settles, the checker's `idle()` resolves and a later `maybeCheck()` is not blocked by the old controller.
    - Two `maybeCheck()` calls in a row, with the port's write held open: exactly one call to `fetchLatest`.
    - Stored `updateCheck: false` and `updateLatestSeen: "1.9.0"`, then a save through `connectionSaver(store, [])` of `{ host: "127.0.0.1", port: 4455 }`: the port's last write still has `updateCheck: false` and `updateLatestSeen: "1.9.0"`.
  - A source check on `src/plugin.ts`: it contains `updates.maybeCheck()` 4 times and `await updates.handleMessage(payload)`, and no `process.on(` or `process.once(`.
- Run: `npx vitest run tests/update-check.test.ts`, then `npx tsc --noEmit`, then `npm run test:mutation -- --here` (before the commit the runner refuses files with uncommitted changes unless `--here` is passed).

**Done when**
- `npx vitest run tests/update-check.test.ts` passes, and every case above is in it.
- `npx tsc --noEmit` passes.
- `npm run test:mutation -- --here` prints `[KILLED] M-UC.1` and `[KILLED] M-UC.2`, and gets at least as far down the list as the baseline run before the first card did (it ends with `All <n> mutations killed` or with the same `Mutation survived!` id as the baseline).
- `git grep -n "api.github.com" -- src` shows exactly one line, in `src/update/update-check.ts`.

**If something doesn't fit:** if an `instanceof UpdateNoStatusError` test fails across the fake's boundary, mark the error with a `noStatus: true` property on a plain `Error` instead of a class, test that, and log it. Keep everything else.

#### Sprint 9: the line and the switch on the settings pages

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Update check plan, Sprints 8 to 13" and "Update check rules, Sprints 8 to 13" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** at the foot of every Fadester for OBS settings page, just above "Fadester for OBS v1.8.5", one line: "Fadester for OBS 1.9.0 is out. Download". Download opens the release page in the browser. In the page's plugin settings there is a ticked box, **Check for updates once a day**. Unticking it hides the line at once. The Midi Fadester pages have the same box in their **OBS connection** section.

**Needs first:** Sprint 8.

**Requirements:** `REQUIREMENTS.md` R-I18N-1, R-I18N-5, R-LANG-3, R-LANG-8.

**Read first**
- `src/pi/pi-bridge.ts` `PiTransport`, `PiStatePayload`, `buildStatePayload`: the Midi Fadester pages' state.
- `src/pi/direct-obs-bridge.ts` `DirectPiTransport`, `broadcast`: the direct pages' `directObsState`.
- `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/plugin-version.js` `showFadesterPluginVersion`: the shared foot line, loaded on every page.
- `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/direct-pi.js` `renderSharedSections`, `updateConnection`, `updateOpenObs`, the `directObsState` handler in `initDirectObsPropertyInspector`.
- `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js` `renderSharedSections`, `updateConnectionPanel`, `bindConnectionPanel`, the `fadesterState` handler.
- `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/help-link.js` `mount`: how a page asks Stream Deck to open a URL (`openUrl`).
- `tests/inspector-i18n.test.ts`: every key used and every key present, in all 13 files.
- `scripts/generate-ui-i18n.ts` `inspectorI18nScript`: writes `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js`.

**Know this first**
- Not `direct-top-status` (cleared on every OBS state) and not `#plugin-version` (`showFadesterPluginVersion` rewrites its `textContent`).
- "Every text is used" in `tests/inspector-i18n.test.ts` scans only the HTML pages, `direct-pi.js` and `pi-common.js`. So each new key must appear quoted in those two runtimes. The helper in `plugin-version.js` gets its words passed in.
- `tests/helpers/inspector-scripts.ts` stubs `plugin-version.js` in the vm page tests, and `tests/helpers/mini-dom.ts` has `appendChild` but no `insertBefore`. The helper only appends, and each runtime calls it before `showFadesterPluginVersion`, so on the first state the line is made first and sits above the version line.
- `tests/helpers/mini-dom.ts` `MiniElement` has a getter for `id` and no setter, and no `href` property at all. The scripts are sloppy-mode, so `line.id = "…"` and `a.href = "…"` are silently dropped there. `MiniElement.onclick` is typed `() => void`, and `tests/**` is type-checked by `npx tsc --noEmit`.
- In `direct-pi.js`'s `directObsState` handler, `showFadesterPluginVersion` runs before `updateLanguage(currentState.language)`. A text worded before `updateLanguage` would stay in the old language after a Language change. In `pi-common.js` the version call already comes after `applyState(p)`, which applies the language.
- Page keys live in `Localization.pi` of the 13 `<lang>.json` files at the plugin root. They are dotless camelCase with `{name}` placeholders. `openObsUnsupported` is the last pi key in each file.
- VJster's own settings page (`io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/`) is a third page family and gets nothing: the check belongs to Fadester for OBS.

**Steps**
1. `src/pi/pi-bridge.ts` `PiTransport`: add `getUpdate?(): UpdatePageState;`. `PiStatePayload`: add `update: UpdatePageState;`. `buildStatePayload`: add `update: this.transport.getUpdate?.() ?? { enabled: true, latest: "" },` after `pressToOpen`.
2. `src/pi/direct-obs-bridge.ts` `DirectPiTransport`: add `getUpdate?(): UpdatePageState;`. In `broadcast`'s `directObsState` object, add the same `update:` line after `pressToOpen`.
3. `src/plugin.ts`: give both bridges `getUpdate: () => updates.pageState()`. Move the `updates` construction above `const bridge` if needed; its `changed()` only runs later, so the order works.
4. `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/plugin-version.js`: add `window.showFadesterUpdate = function (update, words, send)`. It finds or creates `p#update-banner` (class `muted`, appended to `document.body`) holding a `span#update-text` and an `a#update-download`.
   - Ids and the address are set with `setAttribute` (`setAttribute("id", "update-banner")`, `setAttribute("href", "https://github.com/jbrick2070/streamdeck-fadester/releases/latest")`), never with the `id` or `href` properties. The link's `onclick` calls `event.preventDefault()` when there is one, sends `{ event: "openUrl", payload: { url: <that same address> } }`, and returns false.
   - It shows (`style.display = ""`) only when `update` is an object, `update.enabled !== false` and `update.latest` is a non-empty string. Then it sets `update-text` to `words.text + " "` and the link's `textContent` to `words.link`. Otherwise it sets `style.display = "none"`.
   - It never builds the address from `update`.
5. `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/direct-pi.js` `renderSharedSections`: insert one row just before the line that starts `'<div class="editor-actions"><button id="direct-refresh-lists"`: `'<div class="row"><label class="check"><input id="direct-update-check" type="checkbox" checked /> <span data-i18n="updateCheckDaily">Check for updates once a day</span></label></div>',`. Bind it next to the `direct-open-obs` binding: `onchange` sends `sendToPlugin({ event: "setUpdateCheck", enabled: box.checked })`.
6. `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/direct-pi.js` `updateConnection`: after `updateOpenObs(...)`, set `direct-update-check`'s `checked` to `!(state.update && state.update.enabled === false)` unless it has focus (as `updateOpenObs` does).
7. `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/direct-pi.js`, `directObsState` handler: move the existing `showFadesterPluginVersion` line from above `updateLanguage(currentState.language);` to just below it. Between the two, call `window.showFadesterUpdate(currentState.update, { text: T("updateIsOut", { product: PRODUCT_NAME, version: (currentState.update && currentState.update.latest) || "" }), link: T("updateDownload") }, send)`, guarded by `typeof window.showFadesterUpdate === "function"`. The order is then `updateLanguage`, `showFadesterUpdate`, `showFadesterPluginVersion`. The version text is not translated and no test pins its old place (`git grep showFadesterPluginVersion -- tests` finds nothing).
8. `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js` `renderSharedSections`: after the `conn-open-obs-why` paragraph, add `'<div class="row"><label class="check"><input id="conn-update-check" type="checkbox" checked /> <span data-i18n="updateCheckDaily">Check for updates once a day</span></label></div>',`. In `bindConnectionPanel`, bind its `onchange` like `conn-open-obs`, sending `setUpdateCheck`. In `updateConnectionPanel`, set its `checked` to `!(state.update && state.update.enabled === false)` unless it has focus, as in step 6.
9. `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js`, `fadesterState` handler: before `showFadesterPluginVersion`, call `window.showFadesterUpdate(p.update, { text: T("updateIsOut", { product: "Fadester for OBS", version: (p.update && p.update.latest) || "" }), link: T("updateDownload") }, send)`, with the same guard.
10. `tests/helpers/mini-dom.ts` `MiniElement`: add `set id(value: string) { this.setAttribute("id", value); }` next to `get id()`, and `get href(): string { return this.getAttribute("href") ?? ""; }` with `set href(value: string) { this.setAttribute("href", value); }`. This makes `showFadesterPluginVersion`'s existing `line.id = "plugin-version"` findable in the tests too.
11. The 13 `<lang>.json` files at the plugin root: after `openObsUnsupported` in `Localization.pi`, add the three keys from the table below, exactly. Keep "Fadester for OBS" and the placeholders as written.
12. Run `npm run suite:assemble` (it rewrites the language files in their kept format), then `node --import tsx scripts/generate-ui-i18n.ts` (regenerates `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js`). Commit both results.
13. `TESTING.md`: add a new last section, numbered one past the last section there when you start (at commit `3018bfb` the last is `## 1. Language choice`, so it would be `## 2. Update check`; call that number N), titled `Update check`, with this intro: "Needs a build whose version is lower than the newest GitHub release, and the internet." Then item N.1: "Open any Fadester for OBS key's settings: the foot shows 'Fadester for OBS <newest> is out. Download'; Download opens the GitHub release page; untick **Check for updates once a day** in the **Fadester for OBS** line: the line goes at once. Not run yet."
14. `CHANGELOG.md`, under S8's `#### Added`: append `- The settings pages show "Fadester for OBS <version> is out. Download" when GitHub has a newer release, and a switch **Check for updates once a day** to turn the check off (13 languages).`

| Language | `updateCheckDaily` | `updateIsOut` | `updateDownload` |
|---|---|---|---|
| en | Check for updates once a day | {product} {version} is out. | Download |
| de | Einmal am Tag nach Updates suchen | {product} {version} ist da. | Herunterladen |
| es | Buscar actualizaciones una vez al día | Ya está disponible {product} {version}. | Descargar |
| fr | Rechercher les mises à jour une fois par jour | {product} {version} est disponible. | Télécharger |
| it | Cerca aggiornamenti una volta al giorno | È disponibile {product} {version}. | Scarica |
| ja | 1 日 1 回アップデートを確認する | {product} {version} が公開されました。 | ダウンロード |
| ko | 하루에 한 번 업데이트 확인 | {product} {version} 버전이 나왔습니다. | 다운로드 |
| nl | Eén keer per dag naar updates zoeken | {product} {version} is uit. | Downloaden |
| pt_BR | Verificar atualizações uma vez por dia | {product} {version} já está disponível. | Baixar |
| ru | Проверять обновления раз в день | Вышла новая версия: {product} {version}. | Скачать |
| tr | Güncellemeleri günde bir kez denetle | {product} {version} çıktı. | İndir |
| zh_CN | 每天检查一次更新 | {product} {version} 已发布。 | 下载 |
| zh_TW | 每天檢查一次更新 | {product} {version} 已發布。 | 下載 |

**New:** `tests/update-banner.test.ts`, `getUpdate`, `showFadesterUpdate`, `update-banner`, `update-text`, `update-download`, `direct-update-check`, `conn-update-check`, `updateCheckDaily`, `updateIsOut`, `updateDownload`, and in the test helper MiniElement an id setter and href getter and setter

**Keep as is**
- `showFadesterPluginVersion` and `#plugin-version`: the version line keeps its text and stays last.
- `direct-top-status`, `direct-conn-status`, `conn-status`: OBS's status lines say nothing about updates.
- The `direct-open-obs` and `conn-open-obs` rows and their wording.
- VJster's page (`io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/vjster/`), VJster's language files, and the plugin's deck keys (`src/i18n/strings.ts`): no new key there.

**Tests to write**
- `tests/update-banner.test.ts` (SPDX line):
  - Run `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/plugin-version.js` with `runInNewContext` on a `documentFromPage("<html><body></body></html>")` document and a `window` object. Call `showFadesterUpdate({ enabled: true, latest: "1.9.0" }, { text: "Fadester for OBS 1.9.0 is out.", link: "Download" }, send)`. It must show: `#update-banner` with `style.display` `""`, `#update-text` "Fadester for OBS 1.9.0 is out. ", `#update-download` "Download" with `href` `https://github.com/jbrick2070/streamdeck-fadester/releases/latest`.
  - Calling the link's `onclick` through a cast, `(link.onclick as unknown as (event: { preventDefault(): void }) => unknown)({ preventDefault() {} })`, sends exactly one `{ event: "openUrl", payload: { url: "https://github.com/jbrick2070/streamdeck-fadester/releases/latest" } }`.
  - `{ enabled: false, latest: "1.9.0" }`, `{ enabled: true, latest: "" }`, `undefined`: `display` `"none"`. A second call reuses the one `#update-banner` (one element with that id).
  - An `update.latest` of `"https://evil.example/"` still links the fixed address.
  - After `showFadesterUpdate` then `showFadesterPluginVersion("1.8.5")`, `#update-banner` comes before `#plugin-version` among the body's children.
  - `PropertyInspectorBridge` with a transport whose `getUpdate` returns `{ enabled: true, latest: "1.9.0" }`: `buildStatePayload().update` equals it. Without `getUpdate`: `{ enabled: true, latest: "" }`. The same for `DirectObsPropertyInspectorBridge`'s sent `directObsState` (build both as `tests/pi-bridge.test.ts` and `tests/direct-pi-bridge.test.ts` do).
  - Source checks: `direct-pi.js` and `pi-common.js` each contain `event: "setUpdateCheck"` and call `showFadesterUpdate` before `showFadesterPluginVersion` in their state handler. In `direct-pi.js`, `updateLanguage(currentState.language)` comes before `showFadesterUpdate(`.
  - A `MiniElement` given `el.id = "x"` is found by `getElementById("x")` (the new setter).
- Existing `tests/inspector-i18n.test.ts` needs no change. It must pass with the three keys in all 13 files and `io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js` regenerated.
- Run: `npx vitest run tests/update-banner.test.ts tests/inspector-i18n.test.ts tests/i18n-strings.test.ts tests/plugin-version.test.ts tests/pi-bridge.test.ts tests/direct-pi-bridge.test.ts tests/manifest-hygiene.test.ts tests/help-home.test.ts`, then `npm test` (every test that uses `tests/helpers/mini-dom.ts` sees the new setters), then `node --import tsx scripts/suite/assemble.ts --check`, then `npx tsc --noEmit`.

**Done when**
- The run line passes, and `assemble.ts --check` prints no `differs:` line.
- `git grep -c "updateCheckDaily" -- "io.github.jbrick2070.fadester-for-obs.sdPlugin/*.json"` lists 13 files with 1 each.
- `git grep -n "releases/latest" -- io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/plugin-version.js` shows the fixed address, and `plugin-version.js` builds no URL from `update`.

**If something doesn't fit:** ship the line and the switch on the direct pages only (`direct-pi.js`), leave `pi-common.js` alone, and log it. The keys still go in all 13 files.

#### Sprint 10: Fadester Companion for Windows, outside the Microsoft Store

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Update check plan, Sprints 8 to 13" and "Update check rules, Sprints 8 to 13" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** in the ZIP or Suite Setup copy of Fadester Companion on Windows, the footer under Start and Save has a ticked box, **Check for updates once a day**. When GitHub has a newer Companion, a line under it reads "Fadester Companion 1.9.0 is out. Download", and Download opens the release page. The Microsoft Store copy shows neither and never asks.

**Needs first:** nothing (its round starts after the Fadester for OBS round is pushed).

**Requirements:** `REQUIREMENTS.md` R-ID-6, R-STD-1 (Fadester Companion has no rows of its own).

**Read first**
- `tourbox/panel/FadesterTourBox.cs` `SettingsFolder.Packaged`: true for the Store package.
- `tourbox/panel/FadesterTourBox.cs` `PanelWindow` constructor: the footer `TableLayoutPanel` (`footer`, `bar`, `signIn`, `signInNote`, `keepOpen`) and `mainGrid` row 4 (`SizeType.Absolute`, 128).
- `tourbox/panel/FadesterTourBox.cs` `ShowSignIn`: sets `mainGrid.RowStyles[4].Height` to 168 or 128.
- `tourbox/panel/FadesterTourBox.cs` `StartUp`, `ShowFromTray`, `FormClosed` and `FormClosing` handlers, `HidesOnClose`, `AppVersion`, `GetSuite`, `Fail`.
- `tourbox/panel/FadesterTourBox.cs` `PanelWindow.Test`: the sign-in checks of `RowStyles[4].Height`, and the footer check on `start.Parent.Controls`.
- `tourbox/panel/ShowMe.cs` `Readiness.SuiteLine`: joins a lead and link words (no space after 。).
- `tourbox/panel/PanelText.cs` `Messages`, `Get`; `tourbox/panel/PanelExtraText.cs` `Messages`; `tourbox/macos/panel/make-strings.cjs` `catalog`.
- `tests/companion-suite-link.test.ts`: bans `WebClient|HttpClient|HttpWebRequest|DownloadFile` in four named panel files.

**Know this first**
- `tourbox/build.ps1` compiles every `tourbox/panel/*.cs` (`Get-ChildItem ... -Filter '*.cs'`) with `/r:System.Web.Extensions.dll`, so a new file needs no list change. Then it runs `Fadester Companion.exe --self-test`, which calls `PanelWindow.Test`.
- C# 5 only (see the rules). Without an app config, TLS 1.2 is off: set `ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072` before the request.
- `HttpWebRequest.Timeout` covers getting the response, not reading the body. `ReadWriteTimeout` covers each read. The 15 s whole-request limit is a `CancellationTokenSource` with `CancelAfter(15000)` that calls `request.Abort()`.
- The tag is the Suite's version. The Companion's version is in the first asset name matching `FadesterCompanion_<x.y.z>.0_` (v1.8.5 carries `FadesterCompanion_1.8.4.0_x64.msix`). `AppVersion()` gives the build's own `x.y.z`.
- `FormClosed` runs only on a real close. A close that hides to the tray cancels `FormClosing`, so `FormClosed` never runs then. A window built for the self-test or `--render` is `inert`, and `StartUp` returns before its work.

**Steps**
1. Create `tourbox/panel/UpdateCheck.cs`, namespace `Fadester.TourBox`, `internal static class UpdateCheck`, with `ApiUrl = "https://api.github.com/repos/jbrick2070/streamdeck-fadester/releases/latest"`, `PageUrl = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest"`, `IntervalSeconds = 86400`, `RetrySeconds = 3600`, `ReplyLimit = 262144`. In the same file: `internal sealed class UpdateNoStatusException : Exception` with one constructor `(string message) : base(message)`: the error for a request that got no HTTP status.
2. Same class: `internal static Exception FromWebException(WebException e)`: when `e.Response` is null (name lookup, connect, TLS, the timeout or the abort), it returns `new UpdateNoStatusException(e.Message)`; otherwise it reads `(int)((HttpWebResponse)e.Response).StatusCode`, closes the response and returns `new Exception("HTTP "+code)`. `internal static long StampAfter(long now, Exception e)`: `now-IntervalSeconds+RetrySeconds` when `e` is an `UpdateNoStatusException`, else `now`. Then `internal static int[] ParseVersion(string text)` (the same rules as S8's `parseReleaseVersion`: `x.y.z` or `vx.y.z`, no leading zero, each part ≤ 65535, else null). `internal static bool IsNewer(string latest, string own)`. `internal static bool Due(long now, long lastCheck)` (true when `now < lastCheck` or `now - lastCheck >= IntervalSeconds`).
3. Same class: `internal static string ReleasedCompanion(string json)`. It parses with `JavaScriptSerializer` to `Dictionary<string,object>` and walks `assets` (an `ArrayList` of dictionaries). For the first `name` matching `^FadesterCompanion_(\d+\.\d+\.\d+)\.0_` whose group passes `ParseVersion`, it returns that group. Otherwise, or for bad JSON, it returns null.
4. Same class: `internal static string Fetch(string ownVersion, CancellationToken token)`. Set TLS 1.2 as above. Then create the `HttpWebRequest` for `ApiUrl`: `Method="GET"`, `AllowAutoRedirect=false`, `CookieContainer=null`, `UserAgent="fadester-companion/"+ownVersion`, `Accept="application/vnd.github+json"`, `Timeout=10000`, `ReadWriteTimeout=5000` (starting value; settled by the self-test and a check on a slow link). Abort it from the linked token (`CancelAfter(15000)`). Call `GetResponse()` inside `try`; a `WebException` goes to `FromWebException`, and Fetch throws what that returns. Any status but 200 throws. A 3xx comes back as a response, because redirects are off. Read at most `ReplyLimit + 1` bytes, and more than `ReplyLimit` throws `reply too large`. Decode UTF-8 and return `ReleasedCompanion(json)`. Null throws `no Companion version in the reply`.
5. Same file: `internal sealed class UpdateState` with fields `Enabled` (true), `LastCheck` (0) and `LatestSeen` (""). `internal static UpdateState Load(string path)`: a missing file, any exception while reading or parsing, or a value of the wrong kind gives the defaults for that value: `enabled` must be a `bool`, `last_check` is read with `Convert.ToInt64` inside the `try`, `latest_seen` must be a `string`. `internal void Save(string path)`: writes `{"enabled":…,"last_check":…,"latest_seen":"…"}` with `JavaScriptSerializer`, UTF-8 without BOM, creating the folder. It writes atomically, the way `WriteConfig` in `FadesterTourBox.cs` writes config.json: `string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";`, then `try { File.WriteAllText(tmp,json,new UTF8Encoding(false)); if(File.Exists(path)) File.Replace(tmp,path,null); else File.Move(tmp,path); } finally { if(File.Exists(tmp)) File.Delete(tmp); }`. An unreadable file loads as "on", so a torn write would turn a switched-off check back on. Save catches `IOException` and `UnauthorizedAccessException` and logs `update state: <message>` with `Entry.Log`.
6. Same class: `internal static void Test()`, throwing `Exception("update check: <case>")` on a wrong answer, for the cases in "Tests to write".
7. `tourbox/panel/FadesterTourBox.cs` `PanelWindow` fields: `CheckBox updateBox; LinkLabel updateLine; TableLayoutPanel footerGrid; bool settingUpdate, updateWanted, updateLoaded; UpdateState updateState=new UpdateState(); CancellationTokenSource updateCancel; Task<string> updateTask;` and `string UpdateFile() { return Path.Combine(Path.GetDirectoryName(settings),"update-check.json"); }`.
8. Constructor, footer: `footer` becomes `footerGrid` too (`footerGrid=footer;`), with `RowCount=6` and two more `RowStyle(SizeType.AutoSize)`.
   - `updateBox`: a `CheckBox` with `Text=text.Get("updateCheckDaily")`, `AutoSize=true`, `UseMnemonic=false`, `Checked=true`, `Margin=new Padding(6,0,3,0)` (starting value, settled by the `--render` picture), `Visible=!SettingsFolder.Packaged`. Its `CheckedChanged` calls `UpdateSwitched()` unless `settingUpdate`.
   - `updateLine`: a `LinkLabel` like `suiteLink` (`AutoSize=true`, `UseMnemonic=false`, `LinkColor=accent`, `Visible=false`, `Margin=new Padding(4,2,4,0)`, a starting value settled by the `--render` picture). `LinkClicked` opens `UpdateCheck.PageUrl` with `Process.Start(new ProcessStartInfo(UpdateCheck.PageUrl){UseShellExecute=true})` inside `try`, with `catch(Exception e) { Fail(e.Message); }`.
   - Add them at rows 3 and 4, and `keepOpen` moves to row 5. In `footer.ClientSizeChanged`, also set `updateLine.MaximumSize=new Size(Math.Max(200,footer.ClientSize.Width-12),0)`.
9. Constructor, `mainGrid`: the fifth `grid.RowStyles.Add` becomes `new RowStyle(SizeType.AutoSize)`. `ShowSignIn`: remove `mainGrid.RowStyles[4].Height=managed ? 168 : 128;` and keep the rest of that line.
10. Add `internal void ShowUpdate(string latest)`. `updateWanted` is true when `!SettingsFolder.Packaged && updateBox.Checked && UpdateCheck.IsNewer(latest ?? "", AppVersion())`. When it is true, set `updateLine.Text=Readiness.SuiteLine(text.Get("updateIsOut","Fadester Companion",latest),text.Get("updateDownload"))` and `LinkArea` over the last `text.Get("updateDownload").Length` characters (as `suiteLink`). Then set `updateLine.Visible=updateWanted`. Also add `internal bool UpdateShown() { return updateWanted; }`.
11. Add `async void CheckForUpdate()`. It returns when `inert || SettingsFolder.Packaged || updateTask!=null || IsDisposed`. Then:
    - Only on the first call (`if(!updateLoaded)`): `updateState=UpdateState.Load(UpdateFile()); updateLoaded=true;`. After that the state stays in memory, so a `Save` that failed (folder not writable) still leaves `LastCheck` set and no second request goes out that day. Set `updateBox.Checked=updateState.Enabled` under `settingUpdate`. Call `ShowUpdate(updateState.Enabled ? updateState.LatestSeen : "")`.
    - When the switch is off or `!UpdateCheck.Due(now, updateState.LastCheck)`, return. `now` is `(long)(DateTime.UtcNow - new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)).TotalSeconds` (no `ToUnixTimeSeconds` elsewhere in the repo).
    - Otherwise set `updateState.LastCheck=now`, `Save`, create `updateCancel`, and `string own=AppVersion()`.
    - `updateTask=Task.Run(()=>UpdateCheck.Fetch(own,updateCancel.Token))`. `await` it inside `try`, with `catch(Exception e) { if(!updateCancel.IsCancellationRequested) { Entry.Log("update check: "+e.Message); long stamp=UpdateCheck.StampAfter(now,e); if(stamp!=updateState.LastCheck) { updateState.LastCheck=stamp; updateState.Save(UpdateFile()); } } }` and `finally { updateTask=null; }`. A request with no HTTP status is asked again an hour later; any status keeps the day.
    - Afterwards, if `!IsDisposed && updateBox.Checked && latest!=null`: set `LatestSeen`, `Save`, and `ShowUpdate(latest)`.
12. Add `void UpdateSwitched()`. When `inert` (self-test and `--render` windows) it only calls `ShowUpdate(updateBox.Checked ? updateState.LatestSeen : "")` and returns: no `Save`, no cancel, no `CheckForUpdate`. Otherwise it sets `updateState.Enabled=updateBox.Checked` and `Save`s. When off: `if(updateCancel!=null) updateCancel.Cancel();` and `ShowUpdate("")`. When on: `CheckForUpdate()`.
13. Call `CheckForUpdate()` in `StartUp` right after `ReadSettings();`, and in `ShowFromTray` after `Activate();`.
14. In the existing `FormClosed` delegate, first: `if(updateCancel!=null) updateCancel.Cancel();`. No wait: the abort ends the request on its own thread, and the close never stalls for it. Nothing in `FormClosing`.
15. `PanelWindow.Test`:
    - Call `UpdateCheck.Test();` after `VjsterObsPage.Test();`.
    - In the sign-in checks, replace `w.mainGrid.RowStyles[4].Height!=168` and `!=128` with `w.mainGrid.RowStyles[4].SizeType!=SizeType.AutoSize`.
    - Add `string updateDir=Path.Combine(Path.GetTempPath(),"fadester-update-"+Guid.NewGuid().ToString("N"));` and, inside `try` with a `finally` that deletes `updateDir` if it exists (catching `IOException` and `UnauthorizedAccessException`, as the `quietSettings` test does): `foreach(string locale in PanelText.AllLocales) using(var w2=new PanelWindow(new PanelText(locale),true))`, then on `w2`: `settings=Path.Combine(updateDir,"config.json")` first (as the existing self-tests set `w.settings=quietSettings`, so nothing touches the real `%LOCALAPPDATA%\FadesterTourBox`), `Size=MinimumSize` (620 by 540), `ShowSignIn(SignInState.OnByPolicy)`, `ShowUpdate("99.0.0")`, `PerformLayout()` on the window, `mainGrid` and `footerGrid`. It must throw `Exception("update line: footer too short, "+locale)` unless `UpdateShown()` and `footerGrid.Height >= footerGrid.GetPreferredSize(new Size(footerGrid.Width,0)).Height`.
    - Then `updateBox.Checked=false` must give `!UpdateShown()`, and afterwards `File.Exists(Path.Combine(updateDir,"update-check.json"))` must be false (an inert window saves nothing); else throw `Exception("update line: inert window saved, "+locale)`.
16. `tourbox/panel/PanelText.cs` `Messages`, after the `suiteLink` entry: `updateCheckDaily`, `updateIsOut`, `updateDownload` in en, es, fr, zh-CN. `tourbox/panel/PanelExtraText.cs`: the same three keys after `suiteLink` in each of de, it, ja, ko, ru, zh-TW, nl, pt-BR, tr. The texts are S9's table, with `{0}` for `{product}` and `{1}` for `{version}`.
17. Run `node tourbox/macos/panel/make-strings.cjs` and commit `tourbox/macos/panel/PanelStrings.swift`.
18. `TESTING.md`, the `Update check` section from S9: item N.2: "Fadester Companion from Suite Setup or GitHub on Windows, older than the newest release: the footer shows **Check for updates once a day** ticked and, after the window opens, 'Fadester Companion <newest> is out. Download'; Download opens the release page. The Microsoft Store copy shows neither. Not run yet."
19. `CHANGELOG.md`, at the end of `## Unreleased` (after `### Fadester for OBS`): add `### Fadester Companion and Suite Setup`, `#### Added`, and the line `- Windows, outside the Microsoft Store: once a day Fadester Companion asks GitHub for the number of its newest version and says so in the footer, with a switch **Check for updates once a day**. The Store edition never asks.`

**New:** `tourbox/panel/UpdateCheck.cs`, `tests/companion-update-check.test.ts`, `update-check.json`, `UpdateCheck`, `ApiUrl`, `PageUrl`, `RetrySeconds`, `UpdateNoStatusException`, `FromWebException`, `StampAfter`, `ParseVersion`, `IsNewer`, `UpdateState`, `LastCheck`, `LatestSeen`, `last_check`, `latest_seen`, `ReleasedCompanion`, `ReplyLimit`, `IntervalSeconds`, `updateBox`, `updateLine`, `footerGrid`, `settingUpdate`, `updateWanted`, `updateLoaded`, `updateDir`, `updateState`, `updateCancel`, `updateTask`, `UpdateFile`, `ShowUpdate`, `UpdateShown`, `CheckForUpdate`, `UpdateSwitched`

**Keep as is**
- config.json, controls.txt, folds.txt and `Remember`: the update state is its own file, so the first-run and AutoStart checks (`File.Exists(settings)`) see nothing new.
- `suiteLink`, `suiteNote` and their order on the Setup page (`tests/companion-suite-link.test.ts` "is first on the Setup page").
- `bar`'s four buttons (the self-test's footer check on `start.Parent.Controls`).
- `FormClosing`, `HidesOnClose` and the tray hide: a hide never cancels the check.
- `tourbox/build.ps1`, `tourbox/store/make-msix.ps1`, the Store listings.

**Tests to write**
- `UpdateCheck.Test` (run by `--self-test`):
  - `ParseVersion`/`IsNewer`: S8's table (1.9.0 < 1.10.0; 1.9.0 = v1.9.0; 2.0.0 > 1.99.99; null for 1.9, 1.9.0.1, 1.9.0-rc1, v, "", 01.2.3, 1.65536.0, null).
  - `Due`: (100000, 13601) false, (100000, 13600) true, (100000, 200000) true.
  - `ReleasedCompanion`: `{"tag_name":"v1.8.5","assets":[{"name":"io.github.jbrick2070.fadester-for-obs.streamDeckPlugin"},{"name":"FadesterCompanion_1.8.4.0_x64.msix"}]}` gives "1.8.4". No such asset, `{"assets":"x"}`, `FadesterCompanion_1.8.4.1_x64.msix`, `FadesterCompanion_01.8.4.0_x64.msix` and broken JSON give null.
  - No HTTP status: `FromWebException(new WebException("x",WebExceptionStatus.NameResolutionFailure))` is an `UpdateNoStatusException`, and so for `ConnectFailure`, `SecureChannelFailure` and `Timeout`. `StampAfter(100000,new UpdateNoStatusException("x"))` is 17200, with `Due(103599,17200)` false and `Due(103600,17200)` true. `StampAfter(100000,new Exception("HTTP 403"))` is 100000.
  - `UpdateState`: Save then Load in a temp folder round-trips. A second Save over the file replaces it and leaves no `*.tmp` file in the folder. A missing file gives `Enabled` true, `LastCheck` 0 and `LatestSeen` "". A file holding `{"enabled":"yes","last_check":"x","latest_seen":5}` and a file holding `not json` both give those defaults.
- `tests/companion-update-check.test.ts` (SPDX line, source checks):
  - `tourbox/panel/UpdateCheck.cs` contains `AllowAutoRedirect=false`, `CookieContainer=null`, `(SecurityProtocolType)3072`, `UpdateCheck.PageUrl`'s fixed address, and no `"http://`.
  - `FadesterTourBox.cs` calls `CheckForUpdate();` in `StartUp` and gates it on `SettingsFolder.Packaged`.
  - `UpdateCheck.Test();` is in `PanelWindow.Test`.
  - `UpdateCheck.cs` contains `File.Replace(`. `FadesterTourBox.cs` calls `updateCancel.Cancel()` in its `FormClosed` delegate and has no `updateTask.Wait(`.
  - The three keys are in `make-strings.cjs`'s `catalog()` with 13 texts each, `{0}` and `{1}` in every `updateIsOut`.
  - Every text passes `TAKE_VERBS` from `tests/helpers/take-verbs.ts`.
- Change `tests/companion-suite-link.test.ts` ("opens the setup's one stable address…"): its fixed list of four files becomes every `tourbox/panel/*.cs` except `UpdateCheck.cs` (read the folder), so the ban still covers every other panel file and any new one.
- Run: `npx vitest run tests/companion-update-check.test.ts tests/companion-suite-link.test.ts tests/companion-mac-strings.test.ts tests/companion-take-verbs.test.ts tests/companion-one-name.test.ts`, then `powershell -File tourbox/build.ps1 -OutDir $env:TEMP\fc-build` (must end without "Panel self-test failed."), then `node tourbox/macos/panel/make-strings.cjs --check`.

**Done when**
- `tourbox/build.ps1` builds and the panel `--self-test` exits 0, with the footer check passing in all 13 languages.
- The vitest run line passes, and `make-strings.cjs --check` prints "PanelStrings.swift is current."
- `git grep -n "HttpWebRequest" -- tourbox/panel` lists only `UpdateCheck.cs`.

**If something doesn't fit:** if AutoSize leaves the footer short (the self-test's footer check fails), keep row 4 `Absolute` and set its height from what shows. That is 128, plus 40 with the sign-in note, plus 28 with the update box, plus 24 with the update line (starting values, settled by the same self-test check and a `--render` picture in German). In that version step 15's two sign-in checks compare `w.mainGrid.RowStyles[4].Height` with the fallback's heights instead of `SizeType`: `!=196` for "on by policy" (128 + 40 + 28) and `!=156` for "switched off in Windows" (128 + 28), with the update line hidden in both. Log it.

#### Sprint 11: Fadester Companion for Mac, download edition only

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Update check plan, Sprints 8 to 13" and "Update check rules, Sprints 8 to 13" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** in the Mac Fadester Companion from Suite Setup or GitHub, the footer under "Open when I sign in" has a ticked box, **Check for updates once a day**. Under it, when GitHub has a newer Companion, a wrapped line reads "Fadester Companion 1.9.0 is out." with a **Download** button that opens the release page. The Mac App Store edition shows neither and has no code for it.

**Needs first:** Sprint 10 (its three catalog keys and `PanelStrings.swift`).

**Requirements:** `REQUIREMENTS.md` R-ID-6, R-STD-1 (Fadester Companion has no rows of its own).

**Read first**
- `tourbox/macos/panel/HostController.swift` `Edition`: `.download` or `.store`, from Info.plist `FadesterEdition`.
- `tourbox/macos/panel/build.sh`: the `swiftc` line and its source list, the `--store` switch (`store=1`).
- `tourbox/macos/panel/Panel.swift` `Panel`: `init(preview:)`, `previewMode`, `applicationDidFinishLaunching`, `showWindow`, `applicationShouldTerminate`, the footer part of `build()` (`openAtLogin`, `macKeepOpen`), `label`, `button`, `horizontal`, `appVersion`.
- `tourbox/macos/panel/Model.swift` `LocalFiles.support`: the folder of panel-config.json.
- `tourbox/macos/panel/ObsDiscovery.swift` `ObsDiscovery`: the existing `URLSessionConfiguration.ephemeral` pattern.
- `tourbox/macos/panel/Main.swift`: the `--self-test` list.
- `tests/mac-store-edition.test.ts`: source checks on `build.sh` and `Panel.swift`.

**Know this first**
- `build.sh` compiles with `-warnings-as-errors`, Swift 5, for macOS 12 (`async` `URLSession.data(for:delegate:)` is there).
- The store edition is `build.sh --store`. No workflow builds it, so this card pins it with a source test.
- Every use of the new types in `Panel.swift` and `Main.swift` sits inside `#if !FADESTER_STORE`. The store build compiles `UpdateCheck.swift` with its whole body left out.
- `applicationShouldTerminate` returns `.terminateNow` at once when the controls are off: cancel before its first line.
- The `{0}`/`{1}` texts come from the shared catalog via `L("updateIsOut", "Fadester Companion", version)`.
- Cancelling the Swift `Task` that awaits `URLSession.data(for:delegate:)` cancels its URLSession task, and the await throws (standard URLSession behaviour; nobody has run it here). So the panel keeps no fetcher: the task owns it, and a cancel goes through the task.
- An invalidated session cannot start another task, so each check still makes its own fetcher and session, and ends it with `finishTasksAndInvalidate()` on every path.

**Steps**
1. Create `tourbox/macos/panel/UpdateCheck.swift` with the SPDX line, `import Foundation`, and its whole body inside `#if !FADESTER_STORE` … `#endif`.
2. Same file: `enum UpdateCheck` with `apiUrl`, `pageUrl` (the same two addresses as S10), `intervalSeconds: Int64 = 86400`, `retryAfterSeconds: Int64 = 3600` and `replyLimit = 262144`. Add:
   - `static func stampAfter(now: Int64, error: Error) -> Int64`: `now - intervalSeconds + retryAfterSeconds` when `error` is `UpdateError.noStatus`, else `now`.
   - `static func parseVersion(_ text: String) -> [Int]?` (S8's rules)
   - `static func isNewer(_ latest: String, than own: String) -> Bool`
   - `static func due(now: Int64, lastCheck: Int64) -> Bool`
   - `static func releasedCompanion(in data: Data) -> String?` (the S10 asset rule, with `JSONSerialization`)
   - `static func selfTest() throws`, throwing `PanelFailure.message("Self-test: update check, <case>")`.
3. Same file: `struct UpdateState: Codable` with `enabled = true`, `lastCheck: Int64 = 0`, `latestSeen = ""` and `CodingKeys` `enabled`, `last_check`, `latest_seen`. Add `static let file = LocalFiles.support.appendingPathComponent("update-check.json")`, `static func load(from url: URL = file) -> UpdateState` (defaults on any error, wrong value kinds included) and `func save(to url: URL = file)` (creates the folder; writes with `try data.write(to: url, options: .atomic)`, as `Model.swift` writes panel-config.json, because an unreadable file loads as "on"; ignores errors after one `NSLog("update state: …")`). The self-test passes a temp-folder URL to both, so it never writes the real `~/Library/Application Support/FadesterTourBox/update-check.json`.
4. Same file: `final class UpdateFetcher: NSObject, URLSessionTaskDelegate`.
   - Its session uses `URLSessionConfiguration.ephemeral` with `httpShouldSetCookies = false`, `httpCookieAcceptPolicy = .never`, `urlCache = nil`, `timeoutIntervalForRequest = 10` and `timeoutIntervalForResource = 15`, with `self` as delegate.
   - `urlSession(_:task:willPerformHTTPRedirection:newRequest:completionHandler:)` calls `completionHandler(nil)`, refusing every redirect.
   - Same file: `enum UpdateError: Error { case noStatus, status(Int), tooLarge, noCompanionAsset }`. Never `PanelFailure.message("…")` with English words outside the self-test: `tests/companion-mac-strings.test.ts` ("puts no fixed English in the errors the panel shows") scans every panel Swift file but `Main.swift` and allows only messages starting `Self-test`, `Preview ` or `Import preview `.
   - `func fetch(ownVersion: String) async throws -> String` sends GET `apiUrl` with `User-Agent: fadester-companion/<own>` and `Accept: application/vnd.github+json`. The `session.data(for:)` call sits in its own `do`/`catch`: anything it throws (name lookup, connect, TLS, timeout or a cancel) becomes `UpdateError.noStatus`, because no HTTP status came back. Status other than 200 throws `UpdateError.status(code)`. `data.count > replyLimit` throws `UpdateError.tooLarge`. `releasedCompanion` nil throws `UpdateError.noCompanionAsset`.
   - `func finishCheck()` calls `session.finishTasksAndInvalidate()`. That ends the session for good and lets it release its delegate, so a fetcher serves one check only. No `cancel()`: a cancel goes through the Swift `Task` (step 8).
5. `tourbox/macos/panel/build.sh`: add `UpdateCheck.swift` to the `swiftc` source list, after `ObsDiscovery.swift`. Add `store_flags=(); [[ "$store" == 1 ]] && store_flags=(-D FADESTER_STORE)` before the slices loop, and pass `"${store_flags[@]}"` to `swiftc`. Bash 3 on macOS: write it as `${store_flags[@]+"${store_flags[@]}"}` so an empty array does not fail under `set -u`.
6. `tourbox/macos/panel/Panel.swift` `Panel`, inside `#if !FADESTER_STORE`:
   - properties: `private var updateTask: Task<Void, Never>?`, `private var updateState = UpdateState()`, `private let updateBox = NSButton(checkboxWithTitle: L("updateCheckDaily"), target: nil, action: nil)`, `private let updateLabel = NSTextField(wrappingLabelWithString: "")`, `private var updateRow: NSStackView?`.
7. `build()`, after the `if #available(macOS 13.0, *)` block that adds `openAtLogin` and before the `macKeepOpen` label, inside `#if !FADESTER_STORE` and `if paths.edition == .download && !previewMode`:
   - `updateBox.target = self`, `updateBox.action = #selector(updateToggled)`, add it to `root`;
   - `updateLabel.font = .systemFont(ofSize: 11.5)` (the size `label(_:small:)` already uses for small text);
   - `updateRow = horizontal([updateLabel, button(L("updateDownload"), #selector(openUpdatePage))])`, hidden, added to `root`.
8. Inside `#if !FADESTER_STORE`, add:
   - `private func showUpdate(_ latest: String)`: shows the row only when `updateBox.state == .on` and `UpdateCheck.isNewer(latest, than: Panel.appVersion())`. Then `updateLabel.stringValue = L("updateIsOut", "Fadester Companion", latest)`.
   - `private func checkForUpdate()`: the S10 flow. Guards are `paths.edition == .download`, `!previewMode`, `updateTask == nil`. Load the state, set the box, show the stored line, return unless on and due, set and save `lastCheck` first. Then `updateTask = Task { @MainActor in … }`. The task's first line is `let fetcher = UpdateFetcher()`: a new fetcher and session for this check, held by the task only, never stored on `Panel`. It awaits `fetcher.fetch`. On success with the box on, it saves `latestSeen` and calls `showUpdate`. On failure, unless `Task.isCancelled`: `NSLog("update check: …")`, then `let stamp = UpdateCheck.stampAfter(now: now, error: error)`, and when it differs from `updateState.lastCheck`, set it and `save()`. After the `do`/`catch`, on every path: `fetcher.finishCheck()`, then `if !Task.isCancelled { updateTask = nil }` (a cancelled task leaves `updateTask` to whoever cancelled it).
   - The state is loaded once, on the first call (`private var updateLoaded = false`, then `updateState = UpdateState.load(); updateLoaded = true`), and kept in memory afterwards, as in S10.
   - `@objc private func updateToggled()`: save `enabled`. Off: `updateTask?.cancel(); updateTask = nil`, hide the row (the next check's task makes a new fetcher). On: `checkForUpdate()`.
   - `@objc private func openUpdatePage()`: `NSWorkspace.shared.open(URL(string: UpdateCheck.pageUrl)!)`, guarded by `!previewMode`.
9. `applicationDidFinishLaunching`: right after `guard !previewMode else { return }`, call `checkForUpdate()` under `#if !FADESTER_STORE`. `showWindow()`: call it at its end, under the same `#if`.
10. `applicationShouldTerminate`: as its first line, under `#if !FADESTER_STORE`: `updateTask?.cancel()`.
11. `tourbox/macos/panel/Main.swift` `--self-test` list: after `try ObsAccess.selfTest()`, add `try UpdateCheck.selfTest()` under `#if !FADESTER_STORE`.
12. `TESTING.md`, the `Update check` section from S9: item N.3: "Mac Fadester Companion from Suite Setup or GitHub, older than the newest release: the box under Open when I sign in is ticked, and the line with Download shows after the window opens; Download opens the release page; quitting with the controls off ends at once. The Mac App Store edition shows neither. Not run yet."
13. `CHANGELOG.md`, under S10's `#### Added` of `### Fadester Companion and Suite Setup`: append `- Mac, outside the Mac App Store: the same once-a-day check and switch, in the window's footer. The Mac App Store edition is built without it.`

**New:** `tourbox/macos/panel/UpdateCheck.swift`, `apiUrl`, `pageUrl`, `latestSeen`, `UpdateFetcher`, `UpdateError`, `noStatus`, `tooLarge`, `noCompanionAsset`, `finishCheck`, `retryAfterSeconds`, `stampAfter`, `updateLoaded`, `store_flags`, `FADESTER_STORE`, `updateRow`, `updateLabel`, `updateToggled`, `openUpdatePage`, `showUpdate`, `checkForUpdate`, `releasedCompanion`, `replyLimit`, `intervalSeconds`

**Keep as is**
- panel-config.json, `Settings` and `Settings.encoded()`: the update state is its own file, so the ±1,000,000 integer check and the unknown-key drop never see it.
- The header: `versionLabel`, `helpButton` and their constraints (no room beside the version).
- `tourbox/macos/panel/store/panel.entitlements` (already has `network.client`; the store build has no request anyway).
- `ObsDiscovery`, `HostController`, and the order of the existing self-tests in `Main.swift`.

**Tests to write**
- `UpdateCheck.selfTest` (run by the download edition's `--self-test` in `tourbox/macos/package.sh`): S10's version, due, asset and state cases, with a temp folder for the state. `stampAfter(now: 100000, error: UpdateError.noStatus)` is 17200, with `due(now: 103599, lastCheck: 17200)` false and `due(now: 103600, lastCheck: 17200)` true; `stampAfter` for `.status(403)` and for `.tooLarge` is 100000.
- `tests/companion-update-check.test.ts`, add:
  - `UpdateCheck.swift` starts its code with `#if !FADESTER_STORE`, and contains `.ephemeral`, `httpShouldSetCookies = false`, `completionHandler(nil)` and no `"http://`;
  - `build.sh` contains `UpdateCheck.swift` in the `swiftc` line and `-D FADESTER_STORE`;
  - every `UpdateFetcher` and `checkForUpdate` line in `Panel.swift` sits between a `#if !FADESTER_STORE` and its `#endif`;
  - `Main.swift` has `try UpdateCheck.selfTest()`.
  - `Panel.swift` has `UpdateFetcher()` inside the `Task` in `checkForUpdate` (a new fetcher and session per check) and `finishCheck()` after its `do`/`catch`; it has no `updateFetcher` and no `invalidateAndCancel`; `applicationShouldTerminate` holds `updateTask?.cancel()`. `UpdateCheck.swift` has `options: .atomic`, `load(from:` and `save(to:`, and its `selfTest` passes a URL under `FileManager.default.temporaryDirectory` to both.
- Run: `npx vitest run tests/companion-update-check.test.ts tests/mac-store-edition.test.ts tests/companion-mac-guides.test.ts tests/companion-one-name.test.ts tests/companion-mac-strings.test.ts`. After the round's push: `gh workflow run tourbox-macos.yml --ref feat/update-check` (it builds the download app and runs its `--self-test` on arm64 and Intel).

**Done when**
- The vitest run line passes.
- The `tourbox-macos.yml` run on `feat/update-check` is green on both runners.
- `git grep -n "FADESTER_STORE" -- tourbox/macos/panel` shows the `build.sh` flag and the `#if` lines in `UpdateCheck.swift`, `Panel.swift` and `Main.swift`.

**If something doesn't fit:** put the line in the Setup tab instead of the footer (the first row of `setup()`), with the same `#if` and edition guard. Log it.

#### Sprint 12: the words: requirements, privacy, START-HERE, README

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Update check plan, Sprints 8 to 13" and "Update check rules, Sprints 8 to 13" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has written or run this code. The steps come from reading the code at commit `3018bfb`. Expect to adjust them.

**What people will see:** the privacy page the stores link, the requirements, START-HERE and README say what the check sends, that it can be turned off, and that store editions never check.

**Needs first:** Sprints 8 to 11.

**Requirements:** `REQUIREMENTS.md` R-ID-6; `docs/vjster/REQUIREMENTS.md` R-ID-5.

**Read first**
- `REQUIREMENTS.md` `R-ID-6`: "zero cloud services".
- `docs/vjster/REQUIREMENTS.md` `R-ID-5`: VJster's "no update checks".
- `docs/PRIVACY.md`: the Companion's page, linked by both stores. "sends nothing to its maker or to anyone else", the Windows file list, the Mac paragraph, "What it sends, and where", "Last updated: 2026-12-08".
- `docs/START-HERE.md`, first paragraph: "`127.0.0.1` loopback only, no cloud accounts".
- `README.md`: the bullet "The plugin's own settings are in the line at the foot of every settings page".
- `com.jbrick2070.vjster.sdPlugin/manifest.json` `Description`: "nothing leaves this computer".

**Know this first**
- A `git grep` for no-internet claims ("no cloud", "sends nothing", "loopback only", "nothing leaves", "no update checks") at `3018bfb` finds, for these products, only the files above. The rest are store listings (left as they are, because store editions never check) and VJster's own texts (still true).
- The Companion's settings folder is `FadesterTourBox` (`%LOCALAPPDATA%\FadesterTourBox` on Windows, `~/Library/Application Support/FadesterTourBox` on the Mac).

**Steps**
1. `REQUIREMENTS.md` `R-ID-6`: append "One exception: once a day the plugin asks GitHub for the number of its newest release (`src/update/update-check.ts`). Nothing else is sent; GitHub sees the IP address, as with any web page. **Check for updates once a day** on the settings pages turns it off."
2. `docs/vjster/REQUIREMENTS.md` `R-ID-5`: append "Fadester for OBS's once-a-day update check (REQUIREMENTS.md R-ID-6) is Fadester for OBS's own; VJster makes none." Leave `com.jbrick2070.vjster.sdPlugin/manifest.json` `Description` as it is: it stays true.
3. `docs/PRIVACY.md`:
   - First paragraph: "sends nothing to its maker or to anyone else" becomes "sends nothing to its maker or to anyone else, apart from the once-a-day version question below (never in the Microsoft Store or Mac App Store edition)".
   - Windows list: add "**`update-check.json`:** whether the update check is on, when it last asked, and the newest version number it read. Not in the Microsoft Store edition."
   - Mac paragraph: add the same sentence for the download edition's application support folder.
   - "What it sends, and where": add the bullet "**To GitHub, once a day:** the copies from Fadester Suite Setup or GitHub ask `api.github.com` for the number of the newest release. Nothing else is sent; GitHub sees your IP address, as with any web page. Turn it off with **Check for updates once a day** in the window's footer. The Microsoft Store and Mac App Store editions never ask."
   - The sentence "The Companion app's connections to OBS and VJster are local." stays.
   - "Last updated: 2026-12-08" becomes the date of this commit.
4. `docs/START-HERE.md`, first paragraph, after "(…no analytics)": add "Once a day Fadester for OBS and Fadester Companion (outside the app stores) ask GitHub for the number of their newest version. Nothing else is sent; GitHub sees your IP address, as with any web page. Turn it off with **Check for updates once a day** in their settings."
5. `README.md`, after the bullet "The plugin's own settings …": add the bullet "- **Updates:** once a day the plugin asks GitHub for the number of its newest version and shows a line with **Download** on the settings pages when there is a newer one. Nothing else is sent; GitHub sees your IP address, as with any web page. Untick **Check for updates once a day** in the same line to turn it off."
6. `PUBLISHING.md`, "Live publication checklist", item 1 (the list of release assets): after "so no Companion ZIP)" add the sentence "Fadester Companion's update check reads its own version from the asset name FadesterCompanion_<x.y.z>.0_x64.msix, so that file must stay attached to every release."
7. `CHANGELOG.md`, under `### Fadester for OBS` `#### Added`: append `- The requirements, README, START-HERE and the privacy page say what the update check sends and how to turn it off.`
8. `tests/companion-update-check.test.ts`, add: `PUBLISHING.md` contains "update check reads its own version from the asset name". `docs/PRIVACY.md` contains `update-check.json` and "never ask". `REQUIREMENTS.md`'s `R-ID-6` row contains "Check for updates once a day". The English pi text `updateCheckDaily` and the Companion catalog's English `updateCheckDaily` both equal "Check for updates once a day", the same words the docs quote.

**New:** nothing

**Keep as is**
- `tourbox/store/LISTING.md`, `tourbox/store/LISTING-translations.md`, `tourbox/macos/panel/store/LISTING.md`: store editions never check.
- `docs/vjster/PRIVACY.md` and VJster's texts.
- Every version number, and the rest of `PUBLISHING.md` (only step 6's sentence is new).

**Tests to write**
- `tests/companion-update-check.test.ts`: step 8's four checks.
- Run: `npx vitest run tests/companion-update-check.test.ts tests/help-home.test.ts tests/companion-one-name.test.ts tests/manifest-hygiene.test.ts`, then the round check (Testing 3).

**Done when**
- The run line and the full round check pass.
- `git grep -n "update-check.json" -- docs/PRIVACY.md` shows the Windows and Mac lines.
- `git grep -n "Check for updates once a day" -- REQUIREMENTS.md README.md docs/START-HERE.md docs/PRIVACY.md` shows one line in each.
- `git grep -n "update check reads its own version" -- PUBLISHING.md` shows one line.

**If something doesn't fit:** ship steps 1 to 3 (requirements and the privacy page the stores link) and step 6 (the asset sentence), and log the rest as left.

#### Sprint 13: the version numbers for the next Suite release, 1.9.0

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Update check plan, Sprints 8 to 13" and "Update check rules, Sprints 8 to 13" in this file and read those three sections. They set the rounds, the testing, the limits and the push for this card.

**Not built yet.** Nobody has made this change. The steps come from reading the code at commit `3018bfb`, the two raises before it (`3021e52` Release 1.8.5, `9ff4bcf` Companion 1.8.4), PR 113 (`b525e0b`, `47cb350`) and PR 104 (VJster extension 1.8.1), both in `3018bfb`, and the v1.8.5 release text. Expect to adjust them.

**What people will see:** nothing until Claude tags and publishes v1.9.0. Then the release, the Suite Setup file and its wizard, the foot line of every Fadester for OBS settings page, Windows **Installed apps**, the Companion and the Chrome extension all say 1.9.0, and the Microsoft Store listing has a new "What's new" text in 13 languages.

**Needs first:** Sprints 1 to 12 done or blocked, and the draft pull request of `feat/update-check` open (plan, step 7).

**Requirements:** `REQUIREMENTS.md` R-ID-3, R-ID-5.

**Read first**
- `PUBLISHING.md`, "Version numbers at a release": steps 1 to 7 (every file that holds each number), and the paragraph on floors after step 8 (numbers that never change).
- `git show 3021e52` and `git show 9ff4bcf`: the last two raises, file by file.
- `gh release view v1.8.5 --repo jbrick2070/streamdeck-fadester` (read only): the release text whose hand-written part `update-kit/release-1.9.0/notes.md` copies in shape.
- `tourbox/store/LISTING.md`, "What's new in this version"; `tourbox/store/LISTING-translations.md`, line 3 and each language's `**What's new:**` line with the paragraph under it.
- `tourbox/macos/panel/store/LISTING.md`, "Before submitting (owner)", the line "Version: the record's version is set to 1.8.1".
- `tests/manifest-hygiene.test.ts` (the manifest's `Version` is `package.json`'s plus `.0`, and the lock follows), `tests/companion-one-name.test.ts` (Info.plist equals `components.companion.version`), `tests/companion-take-verbs.test.ts` (reads both Microsoft Store listing files), `tests/suite-assemble.test.ts`, `tests/vjster-plugin-package.test.ts`, `tests/suite-setup-version.test.ts`.

**Know this first**
- **The numbers, and the rule behind them.** Every product in this repository moves to **1.9.0**: Fadester for OBS and Fadester Suite Setup, Fadester Companion (Windows, Microsoft Store, Mac and Mac App Store), the VJster Chrome extension and the standalone VJster plugin. The rule, read from git log and `PUBLISHING.md`: a release always raises Fadester for OBS and Suite Setup, the last number when only pins or the number changed (1.8.4 at `84040ff`, 1.8.5 at `3021e52`), the middle number for a new feature (1.8.0, VJster looping). The update check is a new feature, and Midi Fadester (1.9.0) and Playlister (1.10.0) raise their middle number for the same feature. The Companion follows the Suite number, as `9ff4bcf` did ("number matched to Suite 1.8.4"), and the Stores need a number above 1.8.4. The extension is 1.8.1 since PR 104 (`3018bfb`), the version the Chrome Web Store is reviewing, so it needs a number above that. The standalone VJster plugin changed in Sprint 4, so `PUBLISHING.md` step 2 raises it too. One number for all, as the suite-wide steps 1.5.0 and 1.7.0 did.
- **Where each number lives** (checked at `3018bfb`):
  - Fadester for OBS and Suite Setup: `package.json` `version` and `package-lock.json` (two lines); `io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json` `Version` (four parts); `README.md` first paragraph; `docs/ACTIONS.md` example foot line; the copy `assets/manifest.json` and the fourteen bundled profiles (both rewritten by scripts).
  - Standalone VJster plugin: `com.jbrick2070.vjster.sdPlugin/manifest.json` `Version` (four parts), its four profiles (rewritten by `scripts/vjster/build-profiles.ts`), the copy `io.github.jbrick2070.fadester-for-obs.sdPlugin/vjster/manifest.json` (rewritten by `npm run suite:assemble`), `docs/vjster/README.md` line 3, `docs/vjster/TESTING.md` "(1.8.3.0 today)".
  - VJster Chrome extension: `vjster-extension/manifest.json` `version` only.
  - Fadester Companion: `installer/components.json` `components.companion.version` and `tourbox/macos/panel/Info.plist` `CFBundleShortVersionString`. The Microsoft Store listing names it in 13 places, and the Mac App Store listing in one line.
- **No number lives in** `tourbox/store/AppxManifest.xml` (`$VERSION$`, filled by `tourbox/store/make-msix.ps1` from `installer/components.json`), the Companion's .csproj files (the build passes `-p:Version`), the Mac helpers' `Info.plist` files and `tourbox/panel/app.manifest` (`PUBLISHING.md`: not raised), or `CFBundleVersion` (stays 1). There is no Xcode project: `tourbox/macos/panel/build.sh` writes the number into the built app. The help takes its version from `package.json` (`scripts/help/build-help.ts`).
- **The pins do not move here.** `installer/components.json` keeps `midiFadester`, `playlister` and `fadesterForObs` as they are, and `installer/macos/components.json` is not touched. Sprint 14 moves the Midi Fadester and Playlister pins once those two releases are published. Claude moves `fadesterForObs` once v1.9.0 is published.
- **Name neither Midi Fadester 1.9.0 nor Playlister 1.10.0 anywhere in this card.** `scripts/suite/check-release-pins.mjs` holds the tag when the `## 1.9.0` section of `CHANGELOG.md` names a Midi Fadester or Playlister newer than the pins. Sprint 14 adds those names together with the pins.
- **The Store texts.** "What's new" texts are kept only for the Microsoft Store: `tourbox/store/LISTING.md` (English) and `tourbox/store/LISTING-translations.md` (the other 12 languages). The Mac App Store listing keeps no "What's new" (no Companion is live there yet), only its version line. The Store editions never check for updates and show no switch (Sprints 10 and 11), so the Store text does not mention the update check. What the Store edition really gains since 1.8.4 is PR 113's help change (`b525e0b`): the help's Playlister page points to Playlister's panel in OBS. No card of this plan changes the help, so a reverted card changes nothing in the Store texts. `PUBLISHING.md` step 4 sets the limits: 1,500 characters at most per language, none of the verbs `tests/companion-take-verbs.test.ts` lists.
- **Release notes.** `REQUIREMENTS.md` R-ID-3: release notes carry the sentence "Fadester for OBS is an independent third-party plugin and is not made, endorsed, or supported by the OBS Project or Elgato." R-ID-5: no AI labels in them. The "Which file do I need?" block and the checksums of the release text come from the workflows (`release.yml`, `suite-installer.yml`), so the draft holds only the hand-written part.
- If a file this card raises already holds 1.9.0 or more when you start, the card is blocked: write it in update-kit/NEEDS-OWNER.md.

**Steps**
1. Write the test first. Create `tests/release-numbers.test.ts` with the SPDX line and a describe "Release numbers are written everywhere they are shown". Read every number from its source file, never a fixed number, and read every file with `readFileSync(path, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")`, as `tests/companion-take-verbs.test.ts` does: a Windows clone has CRLF line ends.
   - "README and ACTIONS name package.json's version": `README.md` contains `**Fadester for OBS ${version}**`; `docs/ACTIONS.md` contains `Fadester for OBS ${version} · Connected to OBS`.
   - "VJster's docs name the standalone plugin's version": with `v` the `Version` of `com.jbrick2070.vjster.sdPlugin/manifest.json` less its last `.0` (`1.8.3.0` gives `1.8.3`), `docs/vjster/README.md` contains `**VJster ${v}**` and `docs/vjster/TESTING.md` contains `(${v}.0 today)`.
   - "The Store listings name the Companion's version": with `c` the `components.companion.version` of `installer/components.json`, `tourbox/store/LISTING.md` contains `\nVersion ${c}\n`; `tourbox/store/LISTING-translations.md` contains `for version ${c}.` and has exactly 12 lines that start with `**What's new:** ` and end with ` ${c}`; `tourbox/macos/panel/store/LISTING.md` contains `the record's version is set to ${c},`.
   Run `npx vitest run tests/release-numbers.test.ts`. It must fail on the Mac listing line (it still says 1.8.1) and pass the rest. Log the result.
2. Fadester for OBS and Suite Setup (`PUBLISHING.md` step 1): `package.json` `version` becomes `"1.9.0"`. Then run `npm install --package-lock-only`: `git diff --stat package-lock.json` must end with `2 insertions(+), 2 deletions(-)`; anything more, and the card is blocked.
3. `io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json`: `Version` becomes `"1.9.0.0"` (it is `"1.8.5.0"` at `3018bfb`).
4. `README.md` first paragraph: `**Fadester for OBS 1.8.5**` becomes `**Fadester for OBS 1.9.0**`. `docs/ACTIONS.md`: `Fadester for OBS 1.8.5 · Connected to OBS 33.0.1 · Settings` becomes `Fadester for OBS 1.9.0 · Connected to OBS 33.0.1 · Settings`.
5. The standalone VJster plugin (`PUBLISHING.md` step 2): `com.jbrick2070.vjster.sdPlugin/manifest.json` `Version` becomes `"1.9.0.0"` (it is `"1.8.3.0"` at `3018bfb`). Then run `node --import tsx scripts/vjster/build-profiles.ts` (its four profiles change). `docs/vjster/README.md` line 3: `**VJster 1.8.3**` becomes `**VJster 1.9.0**`. `docs/vjster/TESTING.md`: `(1.8.3.0 today)` becomes `(1.9.0.0 today)`.
6. The VJster Chrome extension (`PUBLISHING.md` step 3): `vjster-extension/manifest.json` `"version"` `"1.8.1"` becomes `"1.9.0"`.
7. Fadester Companion (`PUBLISHING.md` step 4): `installer/components.json` `components.companion.version` `"1.8.4"` becomes `"1.9.0"`. `tourbox/macos/panel/Info.plist`: `<key>CFBundleShortVersionString</key><string>1.8.4</string>` becomes `<key>CFBundleShortVersionString</key><string>1.9.0</string>`.
8. `tourbox/store/LISTING.md`, under "What's new in this version": the line `Version 1.8.4` becomes `Version 1.9.0`, and the paragraph under it becomes: `The built-in help's Playlister page now points to Playlister's panel in OBS (Docks → Playlister), which shows what plays now and what comes next. The version number now matches Fadester Suite 1.9.0.`
9. `tourbox/store/LISTING-translations.md`: on line 3, `for version 1.8.4.` becomes `for version 1.9.0.`. In each language, the `**What's new:**` line keeps its word and changes `1.8.4` to `1.9.0`, and the paragraph under it is replaced by:
   - Deutsch (de): `Die Playlister-Seite der integrierten Hilfe verweist jetzt auf das Playlister-Panel in OBS (Docks → Playlister), das zeigt, was gerade läuft und was als Nächstes kommt. Die Versionsnummer entspricht jetzt Fadester Suite 1.9.0.`
   - Español (es): `La página de Playlister de la ayuda integrada ahora remite al panel de Playlister en OBS (Paneles → Playlister), que muestra lo que se reproduce y lo que viene después. El número de versión ahora coincide con Fadester Suite 1.9.0.`
   - Français (fr): `La page Playlister de l’aide intégrée renvoie maintenant au panneau Playlister dans OBS (Docks → Playlister), qui montre ce qui est lu et ce qui vient ensuite. Le numéro de version correspond désormais à Fadester Suite 1.9.0.`
   - Italiano (it): `La pagina di Playlister della guida integrata ora rimanda al pannello di Playlister in OBS (Pannelli → Playlister), che mostra cosa è in riproduzione e cosa viene dopo. Il numero di versione ora corrisponde a Fadester Suite 1.9.0.`
   - 日本語 (ja): `内蔵ヘルプの Playlister のページが、OBS の Playlister パネル（ドック → Playlister）を案内するようになりました。このパネルには再生中の項目と次の項目が表示されます。バージョン番号が Fadester Suite 1.9.0 に揃いました。`
   - 한국어 (ko): `내장 도움말의 Playlister 페이지가 이제 OBS의 Playlister 패널(독 → Playlister)을 안내합니다. 이 패널에는 재생 중인 항목과 다음 항목이 표시됩니다. 버전 번호가 이제 Fadester Suite 1.9.0과 일치합니다.`
   - Русский (ru): `Страница Playlister во встроенной справке теперь указывает на панель Playlister в OBS (Док-панели → Playlister): она показывает, что играет сейчас и что будет дальше. Номер версии теперь соответствует Fadester Suite 1.9.0.`
   - 简体中文 (zh-CN): `内置帮助的 Playlister 页面现在指向 OBS 中的 Playlister 面板（停靠窗口 → Playlister），该面板显示正在播放的项目和下一个项目。版本号现与 Fadester Suite 1.9.0 一致。`
   - 繁體中文 (zh-TW): `內建說明的 Playlister 頁面現在指向 OBS 中的 Playlister 面板（停駐視窗 → Playlister），該面板會顯示正在播放的項目和下一個項目。版本號現在與 Fadester Suite 1.9.0 一致。`
   - Nederlands (nl): `De Playlister-pagina van de ingebouwde help verwijst nu naar het Playlister-paneel in OBS (Docks → Playlister), dat toont wat er speelt en wat er hierna komt. Het versienummer komt nu overeen met Fadester Suite 1.9.0.`
   - Português do Brasil (pt-BR): `A página do Playlister na ajuda integrada agora indica o painel do Playlister no OBS (Painéis → Playlister), que mostra o que está tocando e o que vem a seguir. O número da versão agora corresponde ao Fadester Suite 1.9.0.`
   - Türkçe (tr): `Yerleşik yardımın Playlister sayfası artık OBS'deki Playlister paneline (Paneller → Playlister) yönlendiriyor; bu panel şu an çalanı ve sıradakini gösterir. Sürüm numarası artık Fadester Suite 1.9.0 ile eşleşiyor.`
   The names in brackets are OBS's own menu names, as the help uses them (`docs/help-src/locales/<lang>.json`, key `obsDocks`).
10. `tourbox/macos/panel/store/LISTING.md`: `the record's version is set to 1.8.1` becomes `the record's version is set to 1.9.0`.
11. Read "Notes for certification" in `tourbox/store/LISTING.md` against the Store window: Sprint 10 adds nothing to the Store edition, so nothing there should change. If a note names a button or step that is no longer true, write it in update-kit/NEEDS-OWNER.md and leave the text: it is the owner's.
12. Run `npm run suite:assemble` (it rewrites `assets/manifest.json` and `io.github.jbrick2070.fadester-for-obs.sdPlugin/vjster/manifest.json`), then `npm run build` (it rebuilds the fourteen Fadester for OBS profiles; all fourteen change and are committed).
13. `CHANGELOG.md`:
   - The `## Unreleased` heading becomes `## 1.9.0 - <today, UTC, YYYY-MM-DD>`, and a new, empty `## Unreleased` goes above it. Every section under it stays as it is, `### VJster Chrome extension 1.8.1` (PR 104) included: 1.9.0 is the first GitHub release that carries that change.
   - Right under the new heading, before its first `###`, insert two paragraphs. First: `Fadester for OBS and Fadester Companion (outside the app stores) can tell you when a newer version is out, and VJster gets the fixes from its 2026-12-18 review.` Second: `This release ships Fadester for OBS 1.9.0, Fadester Suite Setup 1.9.0, Fadester Companion 1.9.0, the VJster Chrome extension 1.9.0 and the standalone VJster plugin 1.9.0.` If Sprints 8 to 11 were all reverted, leave out the first clause of the first paragraph; if Sprints 1 to 6 were all reverted, leave out its second clause.
   - Under `### Fadester Companion and Suite Setup` (Sprint 10 made it; make it if Sprint 10 was reverted), after `#### Added`, add `#### Changed` with the line `- Fadester Companion 1.9.0: the built-in help's Playlister page points to Playlister's panel in OBS (**Docks → Playlister**). The Microsoft Store release notes (13 languages) are new.`
14. Create `update-kit/release-1.9.0/notes.md` with exactly the text below, between the two lines of `~~~`. Leave out the words of each reverted card: the Fadester for OBS part of the first bullet needs Sprints 8 and 9, its Companion part Sprint 10 (Windows) or Sprint 11 (Mac); in the VJster bullet, its first sentence (PR 104) always stays, "keeps its own port and its standby when Chrome wakes it" is Sprint 1, "keeps "the video paused last" when Chrome restarts it" Sprint 2, "takes over open video tabs after an update" Sprint 6, the Side Panel sentence Sprint 3, the settings-page sentence Sprint 4. Drop a bullet with nothing left.
   ~~~
   # v1.9.0 release text, the hand-written part

   Claude pastes everything below the line into the v1.9.0 release, between the "Which file do I need?" block and "### Checksums (SHA-256)", which the workflows write.

   ---

   ## What's new in 1.9.0

   This release ships **Fadester for OBS 1.9.0**, **Fadester Suite Setup 1.9.0**, **Fadester Companion 1.9.0** and the **VJster Chrome extension 1.9.0**.

   - **Update check:** once a day, Fadester for OBS and the Fadester Companion from Suite Setup or GitHub ask GitHub for the number of the newest release, and show one line with **Download** when a newer one is out. Nothing else is sent. Untick **Check for updates once a day** to turn it off. The Microsoft Store and Mac App Store editions never ask: their store updates them.
   - **VJster:** the Chrome Web Store copy of the extension now controls videos on every site, as the GitHub download does (untick **Control videos on every site** to keep it to YouTube). The Chrome extension keeps its own port and its standby when Chrome wakes it, keeps "the video paused last" when Chrome restarts it, and takes over open video tabs after an update. The Side Panel answers every button within 2 s, in your language. The VJster settings page in Stream Deck follows the link as it changes and refuses a port outside 1024 to 65535.
   - **Fadester Companion 1.9.0:** the built-in help's Playlister page points to Playlister's panel in OBS (**Docks → Playlister**).

   Full details: [CHANGELOG.md](https://github.com/jbrick2070/streamdeck-fadester/blob/main/CHANGELOG.md) · Setup & Help: [Fadester Help](https://jbrick2070.github.io/streamdeck-fadester/help/)

   Fadester for OBS is an independent third-party plugin and is not made, endorsed, or supported by the OBS Project or Elgato.

   ### Mac

   Quit OBS and Fadester Companion, open `Fadester-Suite-1.9.0-macOS.dmg` and run **Fadester Suite Setup**. It works on Apple silicon and Intel Macs, and needs no administrator password.
   ~~~
15. Check that no old number is left: `git grep -n -I -e "1\.8\.5" -e "1\.8\.4" -e "1\.8\.3\.0" -- package.json io.github.jbrick2070.fadester-for-obs.sdPlugin/manifest.json com.jbrick2070.vjster.sdPlugin/manifest.json vjster-extension/manifest.json installer/components.json tourbox/macos/panel/Info.plist README.md docs/ACTIONS.md docs/vjster/README.md tourbox/store/LISTING.md tourbox/store/LISTING-translations.md` prints only the `fadesterForObs` lines of `installer/components.json` (its `version` and `url`), which Claude moves after publication.
16. After the card's commit (plan, step 2): `git rev-parse --is-shallow-repository`. If it prints `true`, run `git fetch --unshallow --tags`; otherwise `git fetch --tags`. Then `node scripts/release-component-versions.mjs`: both component lines must start with `ok`, and no line may start with `note`. If not, fix it in a commit `Sprint 13 fix: <what>` (commit kind 2, reviewed) before the round check.

**New:** `tests/release-numbers.test.ts` with its three tests, and `update-kit/release-1.9.0/notes.md`.

**Keep as is**
- The pins: `installer/components.json` `midiFadester`, `playlister`, `fadesterForObs`, and all of `installer/macos/components.json`.
- `docs/vjster/STORE.md` (the extension's store text is the owner's), `PUBLISHING.md` (no Maker Console notes: Elgato takes no submissions until the new year), `CFBundleVersion`, `tourbox/panel/app.manifest`, the Mac helpers' `Info.plist` files.
- The floors `PUBLISHING.md` lists ("or later" numbers), and the numbers in `tests/release-component-versions.test.ts` (a pretend history).
- Every older section of `CHANGELOG.md`.

**Tests to write**
- `tests/release-numbers.test.ts`: the three tests of step 1. The Mac listing check fails before step 10.
- Run: `npx vitest run tests/release-numbers.test.ts tests/manifest-hygiene.test.ts tests/companion-one-name.test.ts tests/companion-take-verbs.test.ts tests/suite-assemble.test.ts tests/vjster-plugin-package.test.ts tests/suite-setup-version.test.ts`, then `npx tsc --noEmit` and `npm run validate`.

**Done when**
- The run line passes, and `tests/release-numbers.test.ts` failed before step 10 (logged).
- Step 15's grep prints only the two `fadesterForObs` lines.
- `node scripts/release-component-versions.mjs` prints two lines starting with `ok` and no `note` line.
- The round check passes, with `npm run build` and `npm run validate` (Update check rules, Testing 3, Round 7).

**If something doesn't fit:** if `npm run build` cannot run on this machine, run `npm run build:profiles` (the fourteen profiles hold the version); if `npm run validate` cannot run either, do the other steps, log which one did not run, and write in update-kit/NEEDS-OWNER.md that Claude runs it before tagging. If the Store texts fail `tests/companion-take-verbs.test.ts`, change only the flagged word and log it.

## Part 3: Suite Setup pins, Sprint 14

Suite Setup carries Midi Fadester and Playlister from their own published releases. The owner's rule: whenever an app gets a new version, Suite Setup is moved to it and released again. Midi Fadester 1.9.0 and Playlister 1.10.0 come from their own repositories; this card moves Suite Setup to them before Claude tags v1.9.0.

### Suite Setup pins plan, Sprint 14

**What the owner gets**
- Fadester Suite Setup 1.9.0 installs Midi Fadester 1.9.0 and Playlister 1.10.0, on Windows and on the Mac.
- The tag guard (`scripts/suite/check-release-pins.mjs`) passes for v1.9.0, and a new test keeps the Windows and Mac pins on the same releases.

**Nobody has built this.** The card comes from reading the code at commit `3018bfb`, PR 111 (`d5395f0`) and `installer/README.md` at `3018bfb`. Nothing in it has been run. You make the change and write the test.

**Who does what**
- agy (Gemini 4 Neon, in Antigravity) runs Sprint 14 as a short run of its own, after "Before Sprint 14" says go. It cuts `pins/suite-1.9.0` from `main`, does the card in one commit, pushes after the round passed, and opens one pull request to `main`. It never merges.
- Review before every commit but a log commit: "Run rules for every card, Sprints 1 to 14" (The review), against `PUBLISHING.md`. The report goes to update-kit/reviews/S14.md, in the card's commit.
- Claude (Opus) merges green pull requests, checks the two Mac packages' inner package and identifier with `pkgutil --expand` on the Mac mini (Windows cannot), runs `node scripts/suite/check-release-pins.mjs v1.9.0`, tags v1.9.0, and publishes the release with the text of update-kit/release-1.9.0/notes.md once the owner has signed the Mac dmg. After publication Claude moves the Fadester for OBS pin (`node installer/update-pins.mjs --sd 1.9.0`) in a pull request of its own, as PR 113 did for 1.8.5.
- The owner signs and notarizes the Mac dmg, submits Fadester Companion 1.9.0 to the Microsoft Store (the texts in `tourbox/store/`) and to the Mac App Store, and the VJster extension 1.9.0 to the Chrome Web Store.
- Limits: no force push, no `--no-verify`, no history rewrite, no version raise, no tag, no release, no Store or Chrome Web Store submission, no Mac signing. Never touch the store listings. Never claim anything was tried by a person, in Suite Setup, OBS, Stream Deck, or on a Mac or PC, and never claim the Mac packages were checked with `pkgutil`.

**Rounds.** Round 8: Sprint 14 alone.

**Before Sprint 14.** These checks decide whether the run starts. If `pins/suite-1.9.0` already exists, this is a resumed run: follow "Resuming" in the run rules instead.
1. `gh auth status` says you are logged in. If not, stop and say so.
2. `gh release view 1.9.0 --repo jbrick2070/midi-fadester --json tagName,isDraft,assets` exists, says `"isDraft": false`, and lists `midi-fadester-1.9.0-windows-x64-Installer.exe` and `midi-fadester-1.9.0-macos-universal.pkg`.
3. `gh release view 1.10.0 --repo jbrick2070/obs-playlister --json tagName,isDraft,assets` exists, says `"isDraft": false`, and lists `obs-playlister-1.10.0-windows-x64-Installer.exe` and `obs-playlister-1.10.0-macos-universal.pkg`.
4. `gh pr list --repo jbrick2070/streamdeck-fadester --head feat/update-check --state merged --json number` lists one pull request: Sprint 13's `## 1.9.0` section must be on `main`.
5. If any of 2 to 4 fails: print `WAITING <UTC time> Sprint 14: <what is missing>` as the run's last line and stop. Write nothing in the repo and cut no branch: nothing may be committed on `main`, and no branch exists yet to hold the line. The next run checks again.

**One round, step by step**
1. `git fetch origin`, then `git switch -c pins/suite-1.9.0 --no-track origin/main`. `git status --short` prints nothing outside update-kit/. Note the commit as `<base>`. Append `RUNNING <UTC time> pins/suite-1.9.0 <short sha> start` to update-kit/RUN-LOG.md.
2. Do Sprint 14. It gets one commit (run rules, kind 1) with its changes, its test, its CHANGELOG lines and its review report.
3. Before the commit, run the review on the staged diff (run rules, "The review").
4. Run the round check ("Suite Setup pins rules, Sprint 14").
5. Write the round's line in update-kit/RUN-LOG.md and commit it as a log commit (`update-kit: Round 8 log`).
6. Push: `git push origin pins/suite-1.9.0`. Then `gh workflow run suite-installer.yml --ref pins/suite-1.9.0` (with no `release_tag` it builds Suite Setup from the new pins and attaches nothing; its test "build accepts the pinned inputs" downloads the pinned files and checks their SHA-256), `gh workflow run streamdeck-cross-platform.yml --ref pins/suite-1.9.0` and `gh workflow run tourbox-windows.yml --ref pins/suite-1.9.0`. Follow "Pushing" in the run rules. A red run: "Red CI" in the run rules.
7. `gh pr create --base main --head pins/suite-1.9.0 --title "Suite Setup: pin Midi Fadester 1.9.0 and Playlister 1.10.0 (Windows and Mac)"`, with the body line "Not checked here: the inner package and identifier of the two Mac packages (`pkgutil --expand`, Mac only)." Watch its checks with the bounded block (run rules, "Pushing", step 5), then stop. Nothing goes live: no tag, no release.

**If the step doesn't fit the code,** the card's "Done when" still decides. Reach it the smallest way and log what you did differently.

**If the card is blocked,** log `BLOCKED Sprint 14: <reason>`, write it in update-kit/NEEDS-OWNER.md, revert the card's commit if there is one (run rules, kind 3), make a log commit (`update-kit: stop`) and stop. Push nothing.

### Suite Setup pins rules, Sprint 14

"Update check rules, Sprints 8 to 13" hold for this card too, with these changes:
- The branch is `pins/suite-1.9.0`: where those rules say `feat/update-check`, read `pins/suite-1.9.0`.
- Building 3: this card changes the `midiFadester` and `playlister` pins in `installer/components.json` and `installer/macos/components.json`, and the lines its steps name in `installer/README.md`, `CHANGELOG.md` and update-kit/release-1.9.0/notes.md. It changes no version number and no store listing.
- Testing 3, the round check of Round 8: `npx tsc --noEmit`, `npm test`, and `node scripts/suite/check-release-pins.mjs v1.9.0`, whose exit code must be 0.
- Downloads go to `$env:TEMP\suite-pins-1.9.0`, never into the repo. Delete that folder at the end of the card.

#### Sprint 14: Suite Setup pins Midi Fadester 1.9.0 and Playlister 1.10.0

**Rules first:** find "Run rules for every card, Sprints 1 to 14", "Suite Setup pins plan, Sprint 14" and "Suite Setup pins rules, Sprint 14" in this file and read those three sections. They set the round, the testing, the limits and the push for this card.

**Not built yet.** Nobody has made this change. The steps come from reading the code at commit `3018bfb`, PR 111 (`d5395f0`) and `installer/README.md` at `3018bfb`. Expect to adjust them.

**What people will see:** Fadester Suite Setup 1.9.0, on Windows and on the Mac, installs Midi Fadester 1.9.0 and Playlister 1.10.0.

**Needs first:** Sprint 13 on `main` (the `feat/update-check` pull request merged), and both releases published ("Before Sprint 14").

**Requirements:** `PUBLISHING.md`, "Version numbers at a release", step 8 (in the review prompt: <file> `PUBLISHING.md`, <IDs> `"Version numbers at a release", step 8`). No `REQUIREMENTS.md` row covers the pins.

**Read first**
- `PUBLISHING.md`, step 8 of "Version numbers at a release" and the paragraph after it ("What the three pins are").
- `installer/update-pins.mjs`: `--midi` and `--playlister` download the public Windows installer, compute its SHA-256 and rewrite `version`, `file`, `url` and `sha256` of that entry in `installer/components.json`. It changes no other file.
- `installer/macos/components.json`: `midiFadester` and `playlister`, each with `name`, `version`, `identifier`, `innerPackage`, `file`, `url`, `sha256`. `installer/macos/build-suite.sh` reads it and checks each download against its SHA-256.
- `git show d5395f0` (PR 111, Playlister 1.9.0): the last pin change on both platforms, with its CHANGELOG and `installer/README.md` lines.
- `installer/README.md` on `main`: the bullets "Shipping a new plugin version" and "Pins wait for publication" (quoted in the steps from `3018bfb`).
- `scripts/suite/check-release-pins.mjs` `checkReleasePins({ tag, changelog, components })`, and its test in `tests/help-home.test.ts` ("blocks tagging a suite release when CHANGELOG.md advertises a newer Midi Fadester or Playlister than installer/components.json pins").
- `tests/suite-setup-pages.test.ts`: the four keys of `installer/components.json`.

**Know this first**
- Tags in those two repositories have no `v`: `1.9.0` and `1.10.0`. Asset names are `<repo>-<version>-windows-x64-Installer.exe` and `<repo>-<version>-macos-universal.pkg`, with `<repo>` `midi-fadester` or `obs-playlister`. Each release's text lists checksums as lines `    <file>: <sha256>`.
- A draft cannot be downloaded, so the releases must be published ("Before Sprint 14").
- No test reads `installer/macos/components.json` today: `git grep -n "macos/components" -- tests installer` finds only `installer/README.md` and `installer/macos/setup-app/build.sh`. This card adds `tests/suite-pins.test.ts`.
- The Mac packages' inner package and identifier can only be read with `pkgutil --expand` on a Mac (PR 111 did that). This card keeps `identifier` and `innerPackage` as they are and does not check them; Claude does on the Mac mini before tagging (Who does what).
- The `fadesterForObs` pin stays as it is (1.8.5): Claude moves it after v1.9.0 is published.
- Sprint 13 wrote the `## 1.9.0` section without naming Midi Fadester or Playlister, so the tag guard passed then. This card adds those names with the pins; after it, `node scripts/suite/check-release-pins.mjs v1.9.0` must still pass.

**Steps**
1. `node installer/update-pins.mjs --midi 1.9.0 --playlister 1.10.0`. For each of the two entries it rewrote in `installer/components.json`, compare its `sha256` with the line for that file in the release's text (`gh release view 1.9.0 --repo jbrick2070/midi-fadester --json body`, `gh release view 1.10.0 --repo jbrick2070/obs-playlister --json body`). If they differ, the card is blocked.
2. Download the two Mac packages: `gh release download 1.9.0 --repo jbrick2070/midi-fadester --pattern midi-fadester-1.9.0-macos-universal.pkg --dir $env:TEMP\suite-pins-1.9.0` and `gh release download 1.10.0 --repo jbrick2070/obs-playlister --pattern obs-playlister-1.10.0-macos-universal.pkg --dir $env:TEMP\suite-pins-1.9.0`. For each, `(Get-FileHash -Algorithm SHA256 <file>).Hash.ToLower()` must equal the line for that file in its release's text. If not, the card is blocked.
3. `installer/macos/components.json`, entry `midiFadester`: `version` `"1.9.0"`, `file` `"midi-fadester-1.9.0-macos-universal.pkg"`, `url` `"https://github.com/jbrick2070/midi-fadester/releases/download/1.9.0/midi-fadester-1.9.0-macos-universal.pkg"`, `sha256` the value from step 2.
4. Same file, entry `playlister`: `version` `"1.10.0"`, `file` `"obs-playlister-1.10.0-macos-universal.pkg"`, `url` `"https://github.com/jbrick2070/obs-playlister/releases/download/1.10.0/obs-playlister-1.10.0-macos-universal.pkg"`, `sha256` the value from step 2. In both entries `name`, `identifier` and `innerPackage` stay, and so do `schema` and `comment`. Keep the two-space indent, leave the line ends as they are, and write no BOM.
5. `installer/README.md`, bullet "Shipping a new plugin version" (quoted from `3018bfb`; if the numbers differ by then, replace whatever the command holds): `node installer/update-pins.mjs --midi 1.8.0 --playlister 1.9.0 --sd 1.8.5` becomes `node installer/update-pins.mjs --midi 1.9.0 --playlister 1.10.0 --sd 1.8.5`.
6. `installer/README.md`, bullet "Pins wait for publication" (same: replace whatever numbers stand there): `Midi Fadester 1.8.0, Playlister 1.9.0 and Fadester for OBS 1.8.5` becomes `Midi Fadester 1.9.0, Playlister 1.10.0 and Fadester for OBS 1.8.5`. After the sentence that ends `so v1.8.5's setup carries it.`, insert: `Midi Fadester 1.9.0 and Playlister 1.10.0 were published after v1.8.5 and their pins moved before v1.9.0 was tagged, in components.json and in macos/components.json, so v1.9.0's setup carries them.` (put the two file names in backticks, as the sentence before it does).
7. `CHANGELOG.md`, section `## 1.9.0`:
   - The heading's date becomes today's date (UTC) if the day has changed since Sprint 13.
   - First paragraph: append ` Fadester Suite Setup 1.9.0 brings Midi Fadester 1.9.0 and Playlister 1.10.0, on Windows and Mac.`
   - Second paragraph ("This release ships …"): append ` Midi Fadester moves to 1.9.0 and Playlister to 1.10.0.`
   - Under `### Fadester Companion and Suite Setup`, `#### Changed`: append `- Suite Setup carries Midi Fadester 1.9.0 and Playlister 1.10.0 on Windows and Mac (installer/components.json, installer/macos/components.json).`, with both paths in backticks.
8. `update-kit/release-1.9.0/notes.md`:
   - The line that starts `This release ships`: append ` **Midi Fadester** moves to 1.9.0 and **Playlister** to 1.10.0.`
   - Add, as the first bullet: `- **Midi Fadester 1.9.0 and Playlister 1.10.0 in Suite Setup:** the Windows and Mac setups now install them. [All changes in Midi Fadester 1.9.0](https://github.com/jbrick2070/midi-fadester/releases/tag/1.9.0) · [All changes in Playlister 1.10.0](https://github.com/jbrick2070/obs-playlister/releases/tag/1.10.0)`
9. Create `tests/suite-pins.test.ts` with the SPDX line and the describe "Suite Setup pins: Windows and Mac name the same releases". It reads `installer/components.json` (`win`) and `installer/macos/components.json` (`mac`), and loops over the pairs `midiFadester` / `midi-fadester` and `playlister` / `obs-playlister`:
   - "Midi Fadester and Playlister have the same version on Windows and Mac": `win.components[key].version` equals `mac.components[key].version`.
   - "each pin names its own release's file": with `v` that version, Windows `file` is `${repo}-${v}-windows-x64-Installer.exe` and Mac `file` is `${repo}-${v}-macos-universal.pkg`; each `url` is `https://github.com/jbrick2070/${repo}/releases/download/${v}/${file}`; each `sha256` matches `/^[0-9a-f]{64}$/`, and the Windows and Mac values differ.
   - "the Mac pins keep their package names": `midiFadester` has `identifier` `com.jbrick2070.midi-fadester` and `innerPackage` `midi-fadester.pkg`; `playlister` has `com.jbrick2070.obs-playlister` and `obs-playlister.pkg`.
   - "the tag guard passes for package.json's version": `checkReleasePins({ tag: "v" + version, changelog, components: win })` from `scripts/suite/check-release-pins.mjs`, with `version` from `package.json` and `changelog` the text of `CHANGELOG.md`, returns `problems` of length 0.
   To see the last test catch a stale pin, set `playlister.version` in `installer/components.json` back to `1.9.0` once, run the test (it fails), and put `1.10.0` back. Log it.
10. Delete `$env:TEMP\suite-pins-1.9.0`.

**New:** `tests/suite-pins.test.ts` with its four tests.

**Keep as is**
- `fadesterForObs` and `companion` in `installer/components.json`; `name`, `identifier`, `innerPackage`, `schema`, `comment` in `installer/macos/components.json`.
- `installer/update-pins.mjs` and `scripts/suite/check-release-pins.mjs`.
- Every version number, the store listings, and every older section of `CHANGELOG.md`.

**Tests to write**
- `tests/suite-pins.test.ts`: the four tests of step 9.
- Run: `npx vitest run tests/suite-pins.test.ts tests/help-home.test.ts tests/suite-setup-pages.test.ts tests/manifest-hygiene.test.ts`, then `npx tsc --noEmit` and `node scripts/suite/check-release-pins.mjs v1.9.0` (exit code 0).

**Done when**
- The run line passes, and the stale-pin try of step 9 failed as it should (logged).
- The four new SHA-256 values equal the lines in their releases' texts (logged, one line each).
- `git diff --name-only <base>` lists only `installer/components.json`, `installer/macos/components.json`, `installer/README.md`, `CHANGELOG.md`, `tests/suite-pins.test.ts` and files under update-kit/.
- The round check passes.

**If something doesn't fit:** if `installer/update-pins.mjs` fails, set the four fields of each Windows entry by hand from `gh release download` and `Get-FileHash`, as steps 2 to 4 do for the Mac, and log it. Pin nothing whose SHA-256 differs from its release's text.
