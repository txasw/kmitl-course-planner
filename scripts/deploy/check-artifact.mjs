// Checks a deploy staging folder with deployArtifactProblems and fails on any problem.
// Usage: node scripts/deploy/check-artifact.mjs <staging folder>

import { deployArtifactProblems } from './artifact.mjs';

const [root] = process.argv.slice(2);
if (root === undefined) {
  console.error(
    'usage: node scripts/deploy/check-artifact.mjs <staging folder>',
  );
  process.exit(2);
}
const problems = deployArtifactProblems(root);
for (const problem of problems) {
  console.error(problem);
}
if (problems.length > 0) {
  console.error('the deploy staging is not what the deploy publishes');
  process.exit(1);
}
console.log('the deploy staging holds the app and the Worker bundle alone');
