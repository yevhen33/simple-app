---
name: work-on-issue
description: Use when the user says "work on issue", "pick up issue", pastes a GitHub issue URL, or references a GitHub issue number to implement. Also use when the user asks to "work through the backlog" or "start on the next p0 issue".
---

# Work on GitHub Issue

Orchestrates the full GitHub issue lifecycle for the Weather App: triage → design → implement → local review → ship → iterate on PR feedback to merge-ready state.

> **Plugin dependency:** `superpowers:*` skills used below (`using-git-worktrees`, `brainstorming`, `writing-plans`, `executing-plans`, `verification-before-completion`, `receiving-code-review`) are provided by the **superpowers plugin**. They are not local skill files.

**Repository:** Weather_App
**PR target:** `main`
**Branch convention:** `<type>/<issue-number>-<short-description>` (e.g., `feat/142-bulk-export`)

**Announce:** "Working on issue #`$ARGUMENTS` — setting up workspace."

If `$ARGUMENTS` is empty or the user said "next" / "next p0" / "work through the backlog", start by listing open issues and pick the highest-priority one yourself: `gh issue list --label p0 --state open --limit 20`. Confirm the choice with one short sentence before proceeding.

## Workflow

```dot
digraph workflow {
  rankdir=TB;
  "Parse issue number" -> "Fetch issue from GitHub";
  "Fetch issue from GitHub" -> "Still valid? blockers?" [label="gh issue view"];
  "Still valid? blockers?" -> "Inform user, stop" [label="invalid"];
  "Still valid? blockers?" -> "Skip and pick next" [label="blocked"];
  "Still valid? blockers?" -> "Set terminal title" [label="ready"];
  "Set terminal title" -> "Create worktree";
  "Create worktree" -> "Install dependencies";
  "Install dependencies" -> "Assess scope (LOE)";
  "Assess scope (LOE)" -> "Break into sub-issues" [label="XL — stop"];
  "Assess scope (LOE)" -> "Design + user approval" [label="M/L"];
  "Assess scope (LOE)" -> "Implement directly" [label="XS/S"];
  "Design + user approval" -> "Implement";
  "Implement directly" -> "Quality checks";
  "Implement" -> "Quality checks";
  "Quality checks" -> "Local review (iterate to ≥95%)";
  "Local review (iterate to ≥95%)" -> "Commit, push, open PR";
  "Commit, push, open PR" -> "Request @claude review pr";
  "Request @claude review pr" -> "Address PR feedback";
  "Address PR feedback" -> "Merge-ready?";
  "Merge-ready?" -> "Address PR feedback" [label="no — iterate"];
  "Merge-ready?" -> "Hand off to user" [label="yes"];
}
```

### Phase 0: Setup

1. **Parse** issue number from `$ARGUMENTS` (accept `#42`, `42`, full URL, or empty/"next" → pick highest p0)
2. **Fetch issue:**
   ```bash
   gh issue view <number> --json number,title,body,labels,state,assignees,milestone
   ```
   If closed/resolved, inform user and stop.
3. **Check validity + blockers:**
   - Re-read the issue's `## Context` and `## Scope` against current code (search for files mentioned, run quick greps)
   - Check `## Dependencies` — if any referenced issue isn't merged yet and is a hard blocker, comment on this issue with "Blocked on #X" and pick a different issue
   - If the problem described is already fixed (rare for a P0 backlog), close with explanation and move on
4. **Set terminal title:**
   ```bash
   printf '\033]0;#%s: %s\007' "<number>" "<short-title>"
   ```
5. **Create worktree** from `main` — invoke `superpowers:using-git-worktrees`:
   - Base branch: `main` (pull latest first)
   - Branch name from issue labels:
     - `bug` → `fix/`
     - `type/spec-drift` → `fix/`
     - `documentation` or `type/chore` → `chore/` or `docs/`
     - `type/feature` / `enhancement` / default → `feat/`
     - `type/tech-debt` → `refactor/`
   - Format: `<type>/<number>-<slugified-title>` (max ~6 words in slug)
6. **Install dependencies** in the worktree:
   ```bash
   npm install
   ```
   Required — pre-push hooks need `node_modules`.

### Phase 1: Triage

7. **Validate** the issue scope still matches reality (file paths, line numbers in the issue body — they may have shifted)
8. **Estimate LOE** (XS/S/M/L/XL) and **comment on the issue** if the LOE isn't already there:

   | Size | Criteria | Examples |
   |------|----------|---------|
   | XS | Single file, <20 lines | Typo, copy change, config tweak |
   | S | 1–3 files, <100 lines | Bug fix, small UI tweak, add validation |
   | M | 3–10 files, 100–500 lines | New component, new API endpoint, migration + UI |
   | L | 10+ files, 500+ lines | Feature across multiple domains |
   | XL | Multi-day, cross-cutting | Architecture change, new integration |

   ```bash
   gh issue comment <number> --body "LOE: M — touches schema + API + admin UI; ~6h."
   ```
9. If **XL**: propose breaking into sub-issues, **stop for user approval** before continuing

### Phase 2: Design

10. **XS/S path**: research the fix, state the approach in 1–2 sentences, skip to Phase 3
11. **M/L path**: full design process:
    - Invoke `superpowers:brainstorming` to explore the solution space (especially for schema changes, new abstractions, breaking changes)
    - Invoke `superpowers:writing-plans` to create implementation plan in `.claude/plans/<number>-<slug>.md`
    - **CHECKPOINT — present plan to user and wait for approval before proceeding**
    - Plan must cover: order of operations (DB → shared → API → admin), test strategy, deploy notes (migrations, env vars, Trigger.dev redeploys, Resend templates)
12. **Confidence check** — only proceed at **≥95%** confidence. If below, identify the blocker and resolve it (more research, ask user, prototype)

### Phase 3: Implementation

13. **M/L**: invoke `superpowers:executing-plans`
14. **XS/S**: implement directly
15. **Coding standards** (per `CLAUDE.md`):
    - DB types from Drizzle: `typeof table.$inferSelect` / `$inferInsert`
    - snake_case DB columns, camelCase TypeScript
    - Background jobs in `apps/api/src/jobs/` using Trigger.dev v3 — reference `apps/api/src/jobs/renewal-reminder.ts`
16. **Write tests** for critical paths:
    - Unit tests: business logic, calculations, validation, state machine transitions
    - Integration tests: API endpoints, jobs
    - Edge cases and error paths, not just happy paths
17. **Run quality checks** — all must pass:
    ```bash
    npm run typecheck && npm run lint && npm test
    ```
18. **UI changes**: open the page with `playwright-cli` (per CLAUDE.md) and verify visually. If you can't visually verify, say so explicitly to the user — type-checks don't catch broken UX
19. **Invoke `superpowers:verification-before-completion`** before moving to review

### Phase 4: Local Review (iterate to ≥95% confidence)

**Codex review is intentionally excluded from this workflow** — it tends to block progress and rarely converges. Local review still needs to be extensive: PR Review Toolkit, careful self-review, then `@claude review pr` on the open PR.

20. **PR Review Toolkit:**
    ```
    /pr-review-toolkit:review-pr
    ```
    Covers style, patterns, security, type design, silent failures, test coverage, and comment quality.

21. **Triage every finding** into one of:
    - **Fix now (in this PR):** in-scope defect, real quality problem, or small cleanup tightly coupled to the change. Pre-existing issues touching the same code path generally fall here — fix them while you're in the area.
    - **Spin out to a new GitHub issue:** real problem but out of scope (different subsystem, requires design discussion, larger refactor, or architectural concern). Create with `gh issue create`, link in the PR description as a follow-up, and note it explicitly.
    - **Decline with rationale:** finding doesn't apply or trade-off favors current code. Note reasoning briefly.

    Use judgment — don't dump everything into "follow-up issues" to escape work, and don't expand a focused PR into a sprawling refactor. Bar is **production-ready quality**.

22. **Re-run quality checks** after fixes:
    ```bash
    npm run typecheck && npm run lint && npm test
    ```

23. **Repeat 20–22** until **confidence ≥95%** that the change is correct, complete, and production-ready. State your confidence level explicitly to the user before moving on. If you can't reach 95%, stop and surface the blockers — don't ship anyway.

### Phase 5: Ship & Iterate

You have permission to commit, push, and open PRs. Do these directly — no hand-off.

24. **Commit** using Conventional Commits + HEREDOC body. Stage files explicitly (no `git add -A`):
    ```bash
    git add <files>
    git commit -m "$(cat <<'EOF'
    type(scope): short description

    Resolves #<number>
    EOF
    )"
    ```
    - **No `Co-Authored-By` lines** — all commits authored by Mihail Gumennii
    - **Never use `--no-verify`** — fix the underlying issue
    - One logical commit per PR; squash fixups before pushing
25. **Push the branch:**
    ```bash
    git push -u origin <branch-name>
    ```
26. **Open PR targeting `main`:**
    ```bash
    gh pr create --base main --title "type(scope): description (#<number>)" --body "$(cat <<'EOF'
    ## Summary
    Resolves #<number>

    <one-paragraph why>

    ## Changes
    - <bullet>
    - <bullet>

    ## Test Plan
    - [ ] <how to verify>
    - [ ] <quality checks ran clean>

    ## Deploy Notes
    <env vars / migrations / trigger.dev / resend templates / "No deploy actions required.">

    ## Follow-ups
    - <link to any spun-out issues, or "None">
    EOF
    )"
    ```
27. **Add `QA` label** to the PR
28. **Request `@claude review pr`** as a comment:
    ```bash
    gh pr comment <pr-number> --body "@claude review pr"
    ```
    Tell the user the PR URL and that the review has been requested.

### Phase 6: Iterate on PR Review Until Merge-Ready

29. **Wait for review feedback.** Poll periodically (don't tight-loop sleep):
    ```bash
    gh pr view <pr-number> --json comments,reviews
    gh api repos/:owner/:repo/pulls/<pr-number>/comments
    ```
    Check periodically, or ask the user to ping you when feedback lands.

    **A requested review can fail to arrive. Silence is not a clean bill of
    health, and neither is a green check.** When the run does not deliver, it
    posts a comment titled *"This request was not answered"* carrying a verdict:

    - `refused` — rejected at the API boundary. Either the OAuth token is dead
      (rotation is the only fix, #1959) or the account is inside a usage-limit
      window (it clears itself, #2229). A channel that answered recently, here
      or in a sibling repo, is the second one — wait, then re-request
    - `declined` — **the check is green and nothing happened.** The Claude App
      rejected the workflow file, or an action upgrade changed its trigger
      rules. Read the run log. (A request in backticks or quotes gets NO
      notice at all — the workflow treats it as a mention, #2600. Always send
      it as plain text on its own line.)
    - `no-record` — died before Claude ran. Worth one re-run, unless the log
      shows a write-permission rejection, which re-running never fixes
    - `interrupted` — partial; treat the diff as unreviewed
    - `unclear` / `unknown` — read the run log before assuming anything

    That comment lands on the same thread you are already polling, so treat its
    presence as the answer and stop waiting. Full table and mechanism:
    this skill.

    If neither a review nor that notice has appeared after a few minutes, check
    the run directly rather than waiting longer:
    ```bash
    gh run list --workflow=claude.yml --limit 5 \
      --json databaseId,conclusion,createdAt,event,displayTitle
    ```
    A `skipped` conclusion means the job condition was false — the comment did
    not carry the trigger phrase. A `success` with no review and no notice
    means the phrase was only quoted (a mention, not a request — #2600). No run
    at all means the event never fired, which also happens during a GitHub
    Actions incident. Either way, re-comment as plain text.

30. **Address PR review feedback** with the same triage from Step 21:
    - **Fix in this PR:** in-scope defects, quality issues, code touching this PR's surface area
    - **Spin out:** out-of-scope concerns, larger refactors, architectural debates. Create a GitHub issue, link in a PR comment, reference it
    - **Push back with rationale:** if a suggestion is wrong or trade-off doesn't favor it, reply on the PR thread explaining why. Don't perform agreement — invoke `superpowers:receiving-code-review` if feedback feels off and you need to think it through

    Reply to each review thread to close the loop.

31. **Pre-existing issues** spotted while addressing review feedback:
    - In code you're already touching → fix in this PR
    - Otherwise → create a GitHub issue, link in the PR

32. **Re-run quality checks** after fixes, commit, push:
    ```bash
    npm run typecheck && npm run lint && npm test
    git add <files> && git commit -m "..." && git push
    ```

33. **Re-request `@claude review pr`** if substantive fixes were pushed:
    ```bash
    gh pr comment <pr-number> --body "@claude review pr"
    ```

34. **Iterate** — repeat 29–33 until:
    - All review threads resolved or have a documented reply
    - No outstanding issues remain
    - CI is green
    - You're confident the PR is genuinely merge-ready (not just "tired of iterating")

    If after several rounds you can't converge, stop and ask the user — don't merge marginal work.

35. **Do NOT merge** — Mihail merges manually.

36. **Reset terminal title:**
    ```bash
    printf '\033]0;%s\007' "claude"
    ```

37. **Final summary to user:**
    ```
    ## Summary

    **Issue:** #<number> — <title>
    **Size:** <XS/S/M/L>
    **PR:** <url>
    **Status:** Ready to merge / Awaiting <X>
    **Files changed:** <count>
    **Review iterations:** <count>

    ### What was done
    - <bullets>

    ### Follow-up issues created
    - #<num> — <title>
    - (or "None")

    ### Outstanding (if any)
    - <items requiring user attention>
    ```

38. **Move to next issue** — return to Phase 0 with a fresh worktree, unless the user said to stop or there's a hard schema/migration ordering dependency requiring the previous PR to merge first.

## Rules

1. **Codex review is excluded** — it blocks too often and rarely converges. Loop is: PR Review Toolkit locally → `@claude review pr` on the open PR → iterate.
2. **Confidence ≥95% before opening the PR** — state it explicitly. If you can't reach it, surface blockers; don't ship anyway.
3. **You commit, push, and open PRs.** Then iterate on feedback until merge-ready. The user makes the final merge call.
4. **Never add `Co-Authored-By` lines** — all commits authored by Mihail Gumennii.
5. **Never use `--no-verify`** or skip hooks. Fix the underlying issue.
6. **Always branch from `main`**, always PR into `main` — never `main`.
7. **Conventional Commits** format: `<type>(<scope>): <subject> (#<number>)`. Scopes: `ui`, `api`, `store`, `forms`, `theme`, `build`, `test`.
8. **Quality gate**: `npm run typecheck && npm run lint && npm test` must pass before every push.
9. **Triage every finding** (local review or PR review): fix in PR, spin out as issue, or decline with rationale. Use judgment — don't dump everything into follow-ups, don't bloat the PR. Aim for production-ready quality.
10. **Pre-existing issues** in code you're touching: fix in this PR. Pre-existing issues elsewhere: create a GitHub issue.
11. **Stage files explicitly** — no `git add -A`. Never commit `.env`, credentials, or large binaries.
15. **Never start/stop dev server without checking first** (`lsof -i :4000` for admin, `:4333` for api).
16. In autonomous mode (user said "work through the backlog" / "auto" / "all p0"): commit + push + PR + request `@claude review pr` without pausing per issue. Pause only when:
    - Confidence drops below 95%
    - Hard schema/migration ordering dependency on an unmerged PR
    - User-affecting decision needed (UX choice, business rule)
    - Several rounds of PR review still surfacing critical issues (sign of a bigger problem)

## After Each Issue

- Update `docs/reviews/crm-status-2026-04-27.md` if a P0 closes (mark the corresponding row in §2 as ✅)
- If a `type/spec-drift` issue closes, update Notion via the MCP `notion-update-page` tool to flip the relevant feature's status

## Skipping Issues

If during Phase 1 you find a blocker, comment on the issue and skip:
```bash
gh issue comment <number> --body "Skipping for now — blocked on #<other>. Will revisit after that lands."
```
Then start fresh on the next-priority issue.
