# GitHub and Vercel settings for a public repository

Steps for the repository owner. **Nothing here has been changed by Claude**: these are
settings only you can make. The repository is public, so anyone can read the code and
open pull requests; these settings keep secrets out of it and keep `main` (which
deploys production) behind checks.

Menu names were checked against GitHub's and Vercel's documentation in December 2026.
Where the documentation doesn't name a button exactly, the step says so. GitHub
renames these pages from time to time: older pages called "Advanced Security" _Code
security_ or _Code security and analysis_.

Do the sections in this order:

| Order | What                                        | When                                                       |
| ----- | ------------------------------------------- | ---------------------------------------------------------- |
| 1     | Secret scanning, push protection, alerts    | now                                                        |
| 2     | Actions settings                            | now                                                        |
| 3     | Vercel Git Fork Protection check            | now                                                        |
| 4     | Ruleset protecting `main`                   | after the CI workflow has been pushed and has run once     |
| 5     | Dependabot security updates (they open PRs) | after Vercel Preview isolation (L-02 in the readiness doc) |

---

## 1. Secret scanning, push protection, vulnerability alerts

Repository → **Settings** → in the sidebar section "Security and quality" → **Advanced
Security**.

1. **Private vulnerability reporting**: click **Enable**. Researchers can then report a
   problem privately from the repository's **Security** tab (see `SECURITY.md`)
   instead of opening a public issue.
2. **Dependency graph**: if it shows **Enable**, click it. (The documentation doesn't
   say whether it's on by default for public repositories.)
3. **Dependabot alerts**: click **Enable**. Alerts are private to you and open no pull
   requests.
4. **Secret Protection**: click **Enable**, read the summary, then click **Enable Secret
   Protection**. GitHub scans the code and its history for known credential formats.
5. **Push protection** (in the "Secret Protection" section): click **Enable**. A push
   that contains a recognised secret is then refused.
6. Leave **Dependabot security updates** off for now (step 5 below explains why).

Afterwards, open the **Security** tab. If any secret-scanning alert appears, treat that
credential as leaked: **change it at the provider first** (MongoDB Atlas user password,
Google OAuth secret, Cloudinary key, …), update it in Vercel, then close the alert.
Closing the alert alone doesn't help, because the repository is public. A scan of the
history in this mission found no real secrets (S-20), so none is expected.

If push protection ever blocks one of your pushes, don't choose to bypass it. Remove the
secret from the commit and keep it in Vercel's environment variables.

Sources: [secret scanning](https://docs.github.com/en/code-security/secret-scanning/enabling-secret-scanning-features/enabling-secret-scanning-for-your-repository),
[push protection](https://docs.github.com/en/code-security/secret-scanning/enabling-secret-scanning-features/enabling-push-protection-for-your-repository),
[Dependabot alerts](https://docs.github.com/en/code-security/dependabot/dependabot-alerts/configuring-dependabot-alerts),
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository).

---

## 2. Actions settings

Repository → **Settings** → **Actions** → **General**. Click **Save** under each
section you change.

1. **Actions permissions**: choose **Allow _your account_, and select non-_your
   account_, actions and reusable workflows**, and allow actions created by GitHub. The
   only workflow (`.github/workflows/ci.yml`) uses `actions/checkout` and
   `actions/setup-node` only. Also tick **Require actions to be pinned to a full-length
   commit SHA**: both actions are already pinned that way.
2. **Approval for running fork pull request workflows from contributors**: choose
   **Require approval for all external contributors**. A stranger's pull request then
   runs CI only after you've looked at it.
3. **Workflow permissions**: choose the read-only option (read access to repository
   contents and packages; the documentation doesn't quote this option's exact label).
   CI also asks for `contents: read` only.
4. Leave **Allow GitHub Actions to create and approve pull requests** unticked.

Never add production secrets (database, auth, Cloudinary, Gmail, cron) to GitHub Actions
secrets: CI needs none, and backups must never run in Actions
(`docs/BACKUP_AND_RECOVERY.md`).

Source: [Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository).

---

## 3. Vercel: Git Fork Protection

Vercel builds a deployment for every pull request. For a pull request from a **fork**
(someone else's copy of this public repository), **Git Fork Protection** makes Vercel
wait for you, or a team member, to authorise it: Vercel posts the link as a comment on
the pull request. Without it, a stranger's code could be built and run with this
project's Preview environment variables.

Vercel → the CampusCart project → **Settings** → **Security** → **Git Fork
Protection**: make sure it is **enabled**. The documentation doesn't state the default,
so check it. Vercel's own warning: don't disable it before reviewing the project's
environment variables and `vercel.json`.

Never authorise a fork's deployment unless you've read its changes.

Source: [Vercel security settings](https://vercel.com/docs/project-configuration/security-settings).

---

## 4. Protect `main` with a ruleset

`main` deploys production. A ruleset makes every change go through a pull request whose
CI passes, and stops `main` from being force-pushed or deleted.

**Before you start:** the status check `verify` only appears in GitHub's search after
the CI workflow has run at least once on GitHub. The workflow is part of the local
commits awaiting review (L-01), so they must be pushed to a branch and CI must run
first. Pushing a branch also makes Vercel build a Preview deployment of it. Ideally do
Preview isolation (L-02) before that. Until then, these commits make a Preview answer
503 rather than use the production database name (S-01).

**What changes for you:** you can no longer push straight to `main`. You merge a pull
request instead, and production deploys when you merge.

Repository → **Settings** → in the sidebar section "Code, planning, and automation" →
**Rules** → **Rulesets** → **New ruleset** → **New branch ruleset**.

1. **Ruleset name**: `Protect main`.
2. **Enforcement status**: **Active**.
3. **Bypass list**: leave it empty.
4. **Target branches**: **Add a target** → include the default branch (`main`).
5. Rules under "Branch protections":
   - **Restrict deletions**: on (selected by default).
   - **Block force pushes**: on (selected by default).
   - **Require a pull request before merging**: on. Set **required approvals to 0**.
     GitHub doesn't let the author of a pull request approve it, so with one approval
     required a solo owner could never merge. If someone else later helps maintain the
     project, raise it to 1 and tick **Dismiss stale pull request approvals when new
     commits are pushed**.
   - **Require status checks to pass before merging**: on. Under "Additional settings",
     type `verify`, pick it from the list and click the plus icon. Tick **Require
     branches to be up to date before merging**.
   - Don't require the Vercel check until Preview isolation is done.
6. Click **Create**.

**In an emergency** (for example, CI itself is broken and production needs a fix):
set the ruleset's enforcement status to **Disabled**, merge, then set it back to
**Active**.

Sources: [creating rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository),
[available rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets).

---

## 5. Dependabot security updates — after Preview isolation

**Dependabot security updates** open a pull request whenever a dependency has a known
vulnerability, and Vercel builds a Preview deployment for each of those pull requests.
Until Preview has its own database (L-02), such a preview would run with the current
Preview variables, which may point at production data. Turn it on afterwards:

Settings → **Advanced Security** → **Dependabot security updates** → **Enable**.
Optionally also **Grouped security updates** → **Enable**, so related fixes arrive as
one pull request.

Review each Dependabot pull request like any other: CI must pass, and a major-version
upgrade needs a compatibility check before merging.

Source: [Dependabot security updates](https://docs.github.com/en/code-security/dependabot/dependabot-security-updates/configuring-dependabot-security-updates).

---

## Optional: code scanning

GitHub's CodeQL code scanning is free for public repositories and finds common
vulnerability patterns in the JavaScript/TypeScript code. It runs as a GitHub Actions
check on pull requests. Set it up from Settings → **Advanced Security** → "Code
scanning" (this guide hasn't checked the exact button names; see
[configuring default setup](https://docs.github.com/en/code-security/code-scanning/enabling-code-scanning/configuring-default-setup-for-code-scanning)).
