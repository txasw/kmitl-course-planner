import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

// Pins the properties the site deploy relies on (ADR-0080): the token reaches one step
// of one job in the cloudflare-production environment, that job runs no package the
// build job installed and checks the one artifact it takes from it before installing
// anything, inputs reach scripts only through env, and every action in every workflow is
// pinned by commit SHA.

/** Whether a step runs only for a commit that carries the Worker. */
const FOR_WORKER = "hashFiles('scripts/deploy/check-artifact.mjs') != ''";

const DEPLOY_RUN = [
  'if [ -f scripts/deploy/check-artifact.mjs ]; then',
  '  ./node_modules/.bin/wrangler deploy --config wrangler.jsonc --no-bundle "${RUNNER_TEMP}/deploy/worker/index.js"',
  'else',
  '  ./node_modules/.bin/wrangler deploy --keep-vars',
  'fi',
  '',
].join('\n');

const WORKFLOWS = resolve(process.cwd(), '.github', 'workflows');

const stringMap = z.record(z.string(), z.string());

const stepSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  if: z.string().optional(),
  uses: z.string().optional(),
  run: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
  env: stringMap.optional(),
});

const jobSchema = z.object({
  needs: z.string().optional(),
  if: z.string().optional(),
  environment: z
    .union([
      z.string(),
      z.object({ name: z.string(), url: z.string().optional() }),
    ])
    .optional(),
  permissions: stringMap.optional(),
  concurrency: z
    .object({ group: z.string(), 'cancel-in-progress': z.boolean() })
    .optional(),
  env: stringMap.optional(),
  outputs: stringMap.optional(),
  uses: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
  secrets: z.unknown().optional(),
  steps: z.array(stepSchema).optional(),
});

const workflowSchema = z.object({
  on: z.record(z.string(), z.unknown()),
  permissions: stringMap,
  env: z.unknown().optional(),
  jobs: z.record(z.string(), jobSchema),
});

type Job = z.infer<typeof jobSchema>;
type Step = z.infer<typeof stepSchema>;

function source(file: string): string {
  return readFileSync(join(WORKFLOWS, file), 'utf8');
}

function load(file: string): {
  tree: unknown;
  workflow: z.infer<typeof workflowSchema>;
} {
  const tree: unknown = parse(source(file));
  return { tree, workflow: workflowSchema.parse(tree) };
}

/** Every string in a parsed tree with its dotted path, such as jobs.deploy.steps.4.run. */
function strings(value: unknown, path = ''): [string, string][] {
  const at = (key: string): string => (path === '' ? key : `${path}.${key}`);
  if (typeof value === 'string') return [[path, value]];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => strings(item, at(String(index))));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, item]) =>
      strings(item, at(key)),
    );
  }
  return [];
}

function job(jobs: Record<string, Job>, name: string): Job {
  const found = jobs[name];
  if (found === undefined) throw new Error(`no job ${name}`);
  return found;
}

function steps(found: Job): Step[] {
  return found.steps ?? [];
}

const deploySite = load('deploy-site.yml');
const deployJob = job(deploySite.workflow.jobs, 'deploy');
const buildJob = job(deploySite.workflow.jobs, 'build');

describe('deploy-site workflow', () => {
  it('is called with a commit and dispatched with a release tag', () => {
    const on = z
      .object({
        workflow_call: z.object({
          inputs: z.object({
            ref: z.object({
              required: z.literal(true),
              type: z.literal('string'),
            }),
          }),
          secrets: z
            .object({
              CLOUDFLARE_API_TOKEN: z.object({ required: z.literal(true) }),
            })
            .strict(),
        }),
        workflow_dispatch: z.object({
          inputs: z.object({
            tag: z.object({
              required: z.literal(true),
              type: z.literal('string'),
            }),
          }),
        }),
      })
      .strict()
      .safeParse(deploySite.workflow.on);
    expect(on.success, on.error?.message).toBe(true);

    const check = steps(buildJob)[0];
    expect(check?.id).toBe('ref');
    expect(check?.run).toContain(
      '[[ ! "$DISPATCH_TAG" =~ ^v[0-9]+\\.[0-9]+\\.[0-9]+$ ]]',
    );
    expect(check?.run).toContain('[[ ! "$CALL_REF" =~ ^[0-9a-f]{40}$ ]]');
    expect(check?.run).toContain(`[ "$GITHUB_REF" != 'refs/heads/main' ]`);
  });

  it('builds only a commit that main contains', () => {
    const buildSteps = steps(buildJob);
    const checkout = buildSteps[1];
    expect(checkout?.uses).toMatch(/^actions\/checkout@/);
    expect(checkout?.with?.['fetch-depth']).toBe(0);
    const onMain = buildSteps[2];
    expect(onMain?.name).toBe('Check the commit is on main');
    expect(onMain?.run).toContain(
      'git merge-base --is-ancestor HEAD refs/remotes/origin/main',
    );
    // Recorded for the deploy job only after the check passed.
    expect(buildSteps[3]?.id).toBe('commit');
  });

  it('passes inputs and outputs to scripts only through env', () => {
    for (const [path, value] of strings(deploySite.tree)) {
      if (path.endsWith('.run')) {
        expect(value, path).not.toContain('${{');
      }
      if (value.includes('inputs.')) {
        expect(path).toMatch(/\.env\.[A-Z_]+$/);
      }
    }
  });

  it('reads the repository and nothing more', () => {
    expect(deploySite.workflow.permissions).toEqual({ contents: 'read' });
    for (const found of Object.values(deploySite.workflow.jobs)) {
      expect(found.permissions).toEqual({ contents: 'read' });
    }
  });

  it('deploys in the approved environment, one deploy at a time', () => {
    expect(Object.keys(deploySite.workflow.jobs)).toEqual(['build', 'deploy']);
    expect(buildJob.environment).toBeUndefined();
    expect(deployJob.needs).toBe('build');
    expect(deployJob.environment).toEqual({
      name: 'cloudflare-production',
      url: 'https://kcp.cecs.sh/',
    });
    expect(deployJob.concurrency?.['cancel-in-progress']).toBe(false);
  });

  it('sets the token and the account id on the single deploy step only', () => {
    expect(deploySite.workflow.env).toBeUndefined();
    for (const found of Object.values(deploySite.workflow.jobs)) {
      expect(found.env).toBeUndefined();
    }
    const deploySteps = steps(deployJob);
    const last = deploySteps.length - 1;
    const prefix = `jobs.deploy.steps.${String(last)}.env.`;
    const secretPaths = strings(deploySite.tree)
      .filter(([, value]) => value.includes('secrets.'))
      .map(([path]) => path);
    expect(secretPaths).toEqual([`${prefix}CLOUDFLARE_API_TOKEN`]);
    const varPaths = strings(deploySite.tree)
      .filter(([, value]) => value.includes('vars.'))
      .map(([path]) => path);
    expect(varPaths).toEqual([`${prefix}CLOUDFLARE_ACCOUNT_ID`]);

    const step = deploySteps[last];
    expect(step?.env).toEqual({
      CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
      CLOUDFLARE_ACCOUNT_ID: '${{ vars.CLOUDFLARE_ACCOUNT_ID }}',
      WRANGLER_SEND_METRICS: 'false',
    });
    // The bundle is uploaded as the build job wrote it, named in place of the entry in the
    // configuration, so Wrangler bundles nothing; a tag without the Worker deploys its
    // static site as before.
    expect(step?.run).toBe(DEPLOY_RUN);
  });

  it('checks the artifact before installing, then runs only Wrangler with the token', () => {
    const deploySteps = steps(deployJob);
    // The checkout comes first, so every later step works on the checked commit alone.
    const checkout = deploySteps[0];
    expect(checkout?.uses).toMatch(/^actions\/checkout@/);
    expect(checkout?.with).toEqual({
      ref: '${{ needs.build.outputs.commit }}',
      'persist-credentials': false,
      'sparse-checkout': [
        '/wrangler.jsonc',
        '/site/',
        '/package.json',
        '/pnpm-lock.yaml',
        '/scripts/deploy/',
        '/scripts/shipped-text.mjs',
        '/scripts/write-names.mjs',
        '',
      ].join('\n'),
      'sparse-checkout-cone-mode': false,
    });

    const order = deploySteps.map(
      (step) => step.uses?.replace(/@.*$/, '') ?? step.name,
    );
    expect(order).toEqual([
      'actions/checkout',
      'actions/setup-node',
      'actions/download-artifact',
      'Check the app and the Worker bundle',
      'Place the app beside the landing pages',
      'pnpm/action-setup',
      'Install from the lockfile',
      'Deploy to Cloudflare',
    ]);
    for (const step of deploySteps.slice(2, 5)) {
      expect(step.if, order[deploySteps.indexOf(step)]).toBe(FOR_WORKER);
    }

    const runs = deploySteps.flatMap((step) =>
      step.run === undefined ? [] : [step.run],
    );
    expect(runs[0]).toBe(
      'node scripts/deploy/check-artifact.mjs "${RUNNER_TEMP}/deploy"',
    );
    expect(runs[1]).toContain('cp -R "${RUNNER_TEMP}/deploy/app" site/app');
    expect(runs.slice(2)).toEqual([
      'pnpm install --frozen-lockfile --ignore-scripts',
      DEPLOY_RUN,
    ]);
    for (const step of deploySteps) {
      if (step.uses?.startsWith('actions/setup-node@') === true) {
        expect(step.with).toEqual({ 'node-version': 24 });
      }
    }
  });

  it('gives the build job no channel into the deploy but the commit and one artifact', () => {
    // The deploy job's setup-node step takes no cache input, as the test above pins.
    const transfers = (found: Job) =>
      steps(found).filter((step) =>
        /^actions\/(?:upload|download)-artifact@|^actions\/cache/.test(
          step.uses ?? '',
        ),
      );
    const [upload, ...otherUploads] = transfers(buildJob);
    expect(otherUploads).toEqual([]);
    expect(upload?.uses).toMatch(/^actions\/upload-artifact@/);
    expect(upload?.if).toBe(FOR_WORKER);
    expect(upload?.with).toEqual({
      name: 'site-deploy',
      path: '${{ runner.temp }}/deploy/',
      'retention-days': 1,
      'if-no-files-found': 'error',
    });
    const [download, ...otherDownloads] = transfers(deployJob);
    expect(otherDownloads).toEqual([]);
    expect(download?.uses).toMatch(/^actions\/download-artifact@/);
    expect(download?.with).toEqual({
      name: 'site-deploy',
      path: '${{ runner.temp }}/deploy',
    });
    expect(Object.keys(buildJob.outputs ?? {})).toEqual(['commit']);
  });

  it('builds, tests, stages, and checks the app and the bundle it uploads', () => {
    const buildSteps = steps(buildJob);
    const named = (name: string) => {
      const found = buildSteps.find((step) => step.name === name);
      if (found === undefined) throw new Error(`no build step ${name}`);
      return found;
    };
    expect(named('Build the web app')).toMatchObject({
      if: FOR_WORKER,
      run: 'pnpm site:app',
    });
    const tests = named('Run the deploy tests');
    expect(tests.if).toBe(FOR_WORKER);
    for (const file of [
      'worker/routes.test.ts',
      'worker/egress.test.ts',
      'worker/headers.test.ts',
      'tests/scripts/write-names.test.ts',
    ]) {
      expect(tests.run, file).toContain(file);
    }
    // The dry run runs for every commit and writes where the staging reads it.
    expect(named('Dry run the deploy')).toMatchObject({
      run: 'pnpm exec wrangler deploy --dry-run --outdir "${RUNNER_TEMP}/deploy/worker"',
    });
    expect(named('Dry run the deploy').if).toBeUndefined();
    const stage = named('Stage and check the app and the Worker bundle');
    expect(stage.if).toBe(FOR_WORKER);
    expect(stage.run).toContain(
      'node scripts/deploy/check-artifact.mjs "${RUNNER_TEMP}/deploy"',
    );
  });

  it('checks out without persisting the repository token', () => {
    for (const found of [buildJob, deployJob]) {
      for (const step of steps(found)) {
        if (step.uses?.startsWith('actions/checkout@') === true) {
          expect(step.with?.['persist-credentials']).toBe(false);
        }
      }
    }
  });
});

describe('release workflow', () => {
  it('calls the site deploy with the released commit once a version is tagged', () => {
    const release = load('release.yml').workflow;
    expect(job(release.jobs, 'release').outputs?.published).toBe(
      '${{ steps.changesets.outputs.published }}',
    );
    const call = job(release.jobs, 'deploy-site');
    expect(call.uses).toBe('./.github/workflows/deploy-site.yml');
    expect(call.needs).toBe('release');
    expect(call.if).toBe("needs.release.outputs.published == 'true'");
    expect(call.with).toEqual({ ref: '${{ github.sha }}' });
    // By name, not inherit, so the store secrets never reach the site deploy.
    expect(call.secrets).toEqual({
      CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
    });
    expect(call.permissions).toEqual({ contents: 'read' });
  });
});

describe('ci workflow', () => {
  it('builds the web app under its guard and checks what it ships', () => {
    const web = job(load('ci.yml').workflow.jobs, 'web');
    const runs = steps(web).flatMap((step) =>
      step.run === undefined ? [] : [step.run.trim()],
    );
    expect(runs).toHaveLength(6);
    expect(runs[0]).toBe('pnpm install --frozen-lockfile');
    expect(runs[1]).toBe('pnpm site:app');
    expect(runs[2]).toContain(
      "find site/app/assets -maxdepth 1 -type f -name '*.js'",
    );
    expect(runs[2]).toContain('-ne 1');
    expect(runs[3]).toBe(
      'pnpm exec vitest run --project unit tests/scripts/write-names.test.ts',
    );
    // The same dry run and check as the release deploy, so a pull request meets what
    // the deploy would refuse.
    expect(runs[4]).toBe(
      'pnpm exec wrangler deploy --dry-run --outdir "${RUNNER_TEMP}/deploy/worker"',
    );
    expect(runs[5]).toBe(
      [
        'cp -R site/app "${RUNNER_TEMP}/deploy/app"',
        'node scripts/deploy/check-artifact.mjs "${RUNNER_TEMP}/deploy"',
      ].join('\n'),
    );
  });
});

describe('workflow actions', () => {
  const files = readdirSync(WORKFLOWS).filter((file) => file.endsWith('.yml'));
  const uses = files.flatMap((file) =>
    source(file)
      .split(/\r?\n/)
      .flatMap((line) => {
        const match = /^\s*(?:-\s+)?uses:\s*(\S+)\s*(.*)$/.exec(line);
        return match === null
          ? []
          : [{ file, ref: match[1] ?? '', comment: match[2] ?? '' }];
      }),
  );

  it('pins every action to a full commit SHA with its version', () => {
    expect(uses.length).toBeGreaterThan(0);
    for (const use of uses) {
      if (use.ref.startsWith('./')) continue;
      expect(use.ref, use.file).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
      expect(use.comment, use.ref).toMatch(/^# v\d+\.\d+\.\d+$/);
    }
  });

  it('pins each action to one SHA across the workflows', () => {
    const pins = new Map<string, Set<string>>();
    for (const use of uses) {
      const [action, sha] = use.ref.split('@');
      if (action === undefined || sha === undefined) continue;
      pins.set(action, (pins.get(action) ?? new Set()).add(sha));
    }
    for (const [action, shas] of pins) {
      expect(shas.size, action).toBe(1);
    }
  });
});
