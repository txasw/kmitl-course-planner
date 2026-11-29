# Contributing

## Prerequisites

- Node 24 (see `.nvmrc`)
- pnpm 10 (pinned in `package.json`)

Install dependencies with `pnpm install`. A prepare step installs the git hooks
described below.

## Branch model

The default branch is `main` and it is protected. Direct pushes are rejected.
Every change lands through a pull request from a short lived branch named
`feat/...`, `fix/...`, `chore/...`, or `docs/...`. Merges use linear history,
force pushes and branch deletions are blocked, and the required continuous
integration checks must pass before a pull request can merge.

## Commits

Commits follow Conventional Commits with an imperative subject of 72 characters
or fewer. When the reasoning is not obvious from the diff, add a body that states
why the change was made and what alternative was rejected. Keep commits small and
atomic: one logical change each, and each commit should build and pass its own
gate.

Commit messages must not contain attribution trailers or emoji. The only trailers
allowed are Signed-off-by, Refs and Fixes with issue numbers such as `#12`, and
BREAKING CHANGE. A trailer never carries a link, and a message never ends on a bare
link line. A commit-msg hook enforces this, and continuous integration re checks every
commit in the pull request range with the same rules.

The pull request description gets a narrower check, since it is Markdown that may quote
third party release notes. It rejects a Co-Authored-By line, a link inside a trailer
shaped final paragraph, and a bare link as the last line. The trailer allowlist, the
issue number format, and the emoji rule apply to commit messages only. The rules live in
`scripts/commit-msg-rules.mjs` with tests under `tests/scripts`. Thai text in commit
messages is allowed.

## Local gates

The git hooks run automatically:

- pre-commit runs lint-staged, which formats and lints staged files, and then the full
  type check.
- commit-msg runs the message guard and commitlint.
- pre-push runs the type check and the test suite.

You can run the same gates by hand:

```
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

## Imports

WXT auto imports are off (`imports: false` in `wxt.config.ts`). Every module imports
what it uses explicitly, including `browser`, the WXT helpers such as `defineBackground`,
and React hooks, so code that relies on an auto import fails the type check.

## Bundle size budget

CI zips each production target and fails the build when a zip is larger than its
budget in `scripts/bundle-budget.mjs`. The budget sits a little above the current
size, so the package does not grow by accident. To check a build by hand:

```
pnpm wxt zip -b chrome
pnpm wxt zip -b firefox
node scripts/check-bundle-size.mjs chrome firefox
```

When a change needs more room, first look for what it pulls in, such as a new
dependency or a heavy import. If the growth is justified, raise the budget in the same
pull request and give the new size and the reason in the description. When a change
makes the package smaller, lower the budget to keep the margin small.

For release 1.6 the budget is 320 KiB for each target, an owner decision of
2026-11-22. Replacing libraries with smaller ones to win back room is not pursued for
this release. A change that would go past 320 KiB is reworked to fit rather than raising
the budget.

## Pull requests

Before requesting a merge, perform a written self review of the full diff against
correctness, the security checklist in the pull request template, test coverage for new
logic, copy tone, and commit history quality. Record the findings in the pull request
description using the template. Split a pull request whose diff grows large into
reviewable slices when practical.

A change that users will notice needs a changeset, recorded with `pnpm changeset`. The
changesets feed the changelog and the release notes.

## Design and copy

User facing copy and documentation use plain, neutral, professional English, and
Thai copy follows the same tone. Do not use emoji, decorative punctuation, or
marketing language. Use icon components for visual affordances.

## Site deploys

The project site at https://kcp.cecs.sh/ is the Cloudflare Worker `kcp-landing` that
`wrangler.jsonc` describes. Its landing pages are the committed `site/` folder, rendered by
`pnpm site:build` from `scripts/landing` and served as static assets (ADR-0066). The web
version (Beta) at `/app/` and `/app/en/` is built by `pnpm site:app` into `site/app`, which
is not committed, and is served as static assets beside them. The Worker script in `worker/`
runs first only for `/api` and `/api/*`, where it forwards the public course reads, and for
a missing file (ADR-0080). The workflow `.github/workflows/deploy-site.yml` deploys all three
when a version is released, after the owner approves the deploy. Workers Builds is
disconnected, so a merge to `main` alone deploys nothing.

### Rules

- Run `pnpm site:build` after any change to the landing copy, the renderer, the stylesheet,
  the script, or the images, and commit the result. Continuous integration renders the site
  again and fails when `site/` differs, so `main` never holds a stale page, and the deploy
  runs the same check before it publishes anything.
- The page states the version in `package.json`. The release workflow runs
  `pnpm release:version`, which is `changeset version` followed by `pnpm site:build`, so the
  Changesets release pull request carries the rebuilt `site/`. Merging it tags the release,
  and the release workflow then deploys the page that states the new version. Nothing needs
  bumping by hand after a release. The site test fails when the committed page states any
  other version than `package.json`.
- A landing change goes live with the next release. A change merged to `main` between
  releases waits for it, so copy that describes an unreleased feature can merge with that
  feature.

### How a deploy runs

The deploy workflow has two jobs. The `build` job runs only from `main`, without any
credential. It checks out the released commit and fails unless `main` contains that commit,
records the commit, installs the dependencies from the lockfile, and checks that `site/` is
current. When the commit carries the Worker deploy, which `scripts/deploy/check-artifact.mjs`
marks, it then builds the web app with `pnpm site:app`, runs the deploy tests (the route table
and its reference literals, the egress allowlist, the header sets, and the write name scan), runs
`wrangler deploy --dry-run --outdir`, which bundles the Worker into `index.js` and writes a
`README.md` beside it, stages the app and that bundle in one folder, checks the folder with
`scripts/deploy/check-artifact.mjs`, and uploads it as the artifact `site-deploy`. A commit
without the Worker gets the dry run alone and uploads nothing.

The `deploy` job runs in the GitHub Environment `cloudflare-production`. It checks out
`wrangler.jsonc`, `site/`, `package.json`, `pnpm-lock.yaml`, and the artifact check with the
two modules it reads from the recorded commit, so the configuration and the landing pages are
the reviewed bytes and never a file the build job wrote. When the commit carries the Worker, it
downloads `site-deploy` and, before it installs anything, runs
the artifact check from the commit with Node alone: the folder must hold the two app pages,
one script and one stylesheet under `app/assets`, and the bundle and its note, nothing else,
and no file may hold the debug canary or a registration write name. It then places the app
at `site/app`, installs the dependencies again from the lockfile with lifecycle scripts
disabled and no cache, so every package Wrangler loads matches its locked integrity hash,
and runs `wrangler deploy --no-bundle` with the bundle named on the command line, so nothing
is bundled or built while the token is in scope. A commit without the Worker runs
`wrangler deploy` on its static site, as before. The packages of the build job, pinned by
their lockfile hashes, still build the app and the bundle; what the split guarantees is that
none of them runs while the token is in scope, none can change the configuration or the
landing pages, and the deploy job checks the shape and the text of what it publishes with
code from the commit. The token is set on the single deploy step only. The release workflow
passes the token to the called workflow by name, since a called workflow reads an
environment secret only when its caller passes it. Deploys never overlap, and a running
deploy is never cancelled. The `web` job in `ci.yml` runs the same dry run and the same
check, so a pull request fails on what the deploy would refuse.

The environment `cloudflare-production` has these settings:

| Setting                      | Value                                              |
| ---------------------------- | -------------------------------------------------- |
| Required reviewer            | The owner, who approves every deploy               |
| Deployment branches and tags | `main` only, since both deploy paths run on `main` |
| Environment secret           | `CLOUDFLARE_API_TOKEN`, the custom token below     |
| Environment variable         | `CLOUDFLARE_ACCOUNT_ID`, the Cloudflare account id |

The token lives only as that environment secret, never as a repository secret. It is a
custom API token, never the Global API Key and never the Edit Cloudflare Workers template,
which also grants KV, R2, and tail access. It has these permissions and expires one year
after it is created:

- Account, the one account: Workers Scripts Edit, to upload the Worker and its assets.
- Account, the one account: Account Settings Read, which Wrangler reads at deploy.
- Zone, `cecs.sh` only: Workers Routes Edit, for the custom domain route.
- Zone, `cecs.sh` only: Zone Read.

DNS Edit is not needed, because the custom domain and its record already exist. If a deploy
fails with a permission error, add only the scope that the error names and record it in this
list. Before the token expires, create a new one with the same permissions, replace the
environment secret, and delete the old token.

### Redeploy and roll back

To deploy a released tag again, or to roll back to an earlier one, open Actions, choose
Deploy site, and run the workflow from `main` with the tag, such as `v1.7.2`. The workflow
accepts only a tag of the form `v` followed by three numbers separated by dots whose commit
`main` contains, and it stops when it is run from any other branch or tag. The owner
approves the deploy in the environment review before it runs. A tag released before the
Worker, such as `v1.7.3`, has no `scripts/deploy/check-artifact.mjs`, so it deploys its
committed `site/` as static assets alone, as its release did. That tag's `wrangler.jsonc` does
not set `keep_vars`, so the workflow deploys it with `--keep-vars`, which keeps the dashboard
variable `UPSTREAM_MODE`; without it the rollback would drop the kill switch, and the next
release would bring the forwarder up as on. For an immediate revert, the Worker's Deployments
page in the Cloudflare dashboard can also restore an earlier version; the next deploy from
the workflow replaces it.

### Workers Builds

Cloudflare Workers Builds deployed the site from `main` before this workflow. It is
disconnected in the `kcp-landing` Worker's dashboard settings, under Build, so no push
starts a build and only the release deploy publishes the site. Keep it disconnected: a
build from `main` would deploy unreleased code.

### The salt of the client key

The Worker counts each client under a salted hash of its address, and the salt is the
Worker secret `CLIENT_KEY_SALT`. It is never in a committed file. Set it once, before the
first deploy that carries the Worker, from a terminal signed in to the account:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" | pnpm exec wrangler secret put CLIENT_KEY_SALT --name kcp-landing
```

A deploy never removes a secret. Without it the Worker cannot build a client key, so every
`/api` request answers unavailable while the landing pages and the app still load. Setting
a new salt only starts the short rate limit counters again.

### Rate limit namespaces

The four rate limit bindings in `wrangler.jsonc` use these namespaces of the account, at
the same limits as `worker/wrangler.test.jsonc`. The test and the end to end configurations
use other ids, which never reach the account.

| Binding             | Namespace id | Limit                      |
| ------------------- | ------------ | -------------------------- |
| `UPSTREAM_CLIENT`   | `8001`       | 40 misses per 60 seconds   |
| `UPSTREAM_BUDGET`   | `8002`       | 120 misses per 60 seconds  |
| `UPSTREAM_KEY`      | `8003`       | 2 misses per 10 seconds    |
| `UPSTREAM_FAILURES` | `8004`       | 10 failures per 60 seconds |

### The kill switch

The dashboard variable `UPSTREAM_MODE` of the `kcp-landing` Worker stops upstream traffic
at once, without a release. It is never set in `wrangler.jsonc`, and every deploy from the
workflow keeps the dashboard value: a deploy with the Worker through `keep_vars` in
`wrangler.jsonc`, and a rollback to a tag from before the Worker through `--keep-vars`.

| Value           | What `/api` does                                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Absent, or `on` | Serves copies and forwards a miss to KMITL within the limits.                                                                |
| `cache-only`    | Serves copies and answers busy on a miss, so nothing reaches KMITL.                                                          |
| `off`           | Answers unavailable, with a retry after 60 seconds, to every request that passes the method, path, client, and query checks. |
| Any other value | Acts as `off`, so a typo stops upstream traffic rather than letting it through.                                              |

To set it, open the `kcp-landing` Worker in the dashboard, Settings, Variables and Secrets,
add a variable of type text named `UPSTREAM_MODE` with the value `off` or `cache-only`, and
deploy the change there; it applies from that version on. To turn the forwarder back
on, set the value to `on` or delete the variable, and deploy the change. Never use the
dashboard to change anything else in the Worker; the next release deploy would replace it.

### Operating rules

These keep docs/PRIVACY.md true. A change to any of them needs a change to the policy first.

- Never run `wrangler tail` against the production Worker, since it streams every request.
- Workers logs and invocation logs stay off. The landing test pins observability, log push,
  and source map upload off in `wrangler.jsonc`.
- Bot Fight Mode, challenges, and Turnstile stay off for kcp.cecs.sh, because each sets a
  cookie.
- No WAF rate limiting rule, because it would record the address and search of students
  using the web version. The one WAF custom rule refuses `/api/` requests that do not come
  from the app, and is created only after a release carrying the policy that names its
  security log is deployed.
- The zone's URL normalization setting is recorded here, since the Worker's path matching
  runs after it: incoming URLs are normalized, as by default, with the default Cloudflare
  type, which applies the RFC 3986 rules, turns backslashes into slashes, and merges repeated
  slashes. It may turn some paths with encoded unreserved characters, dot segments,
  backslashes, or repeated slashes into one of the six `/api` paths, which is harmless
  because it never yields a path outside them.

### Domain

Do not add the domain in the dashboard. The route in `wrangler.jsonc`, `kcp.cecs.sh` with
`custom_domain` set, makes the first deploy create the DNS record and the certificate on the
`cecs.sh` zone, which is on the same account. The `workers.dev` address and preview URLs
stay off through the same file, so the site has one public address.

After the first deploy, verify the domain in Google Search Console through a DNS TXT record
on `cecs.sh` and submit https://kcp.cecs.sh/sitemap.xml. Set the repository website and both
store listings' homepage to https://kcp.cecs.sh/. Bing reads the same sitemap, and the
Crawler Hints setting on the `cecs.sh` zone tells it when a page changes.
