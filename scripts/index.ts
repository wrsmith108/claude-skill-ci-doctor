#!/usr/bin/env npx tsx

/**
 * CI Doctor - Diagnose and fix common CI/CD pipeline issues
 *
 * Usage:
 *   npx tsx ~/.claude/skills/ci-doctor/scripts/index.ts [project-dir] [--json]
 *
 * Options:
 *   --json    Output results as JSON instead of markdown
 *   --help    Show this help message
 */

import * as path from 'path';
import {
  generateHealthReport,
  formatReportAsMarkdown,
  CIHealthReport,
} from './checks.js';

function printHelp(): void {
  console.log(`
CI Doctor - Diagnose and fix common CI/CD pipeline issues

USAGE:
  npx tsx ~/.claude/skills/ci-doctor/scripts/index.ts [project-dir] [options]

OPTIONS:
  --json    Output results as JSON instead of markdown
  --help    Show this help message

EXAMPLES:
  # Check current directory
  npx tsx ~/.claude/skills/ci-doctor/scripts/index.ts

  # Check specific project
  npx tsx ~/.claude/skills/ci-doctor/scripts/index.ts /path/to/project

  # Output as JSON
  npx tsx ~/.claude/skills/ci-doctor/scripts/index.ts --json

CHECKS PERFORMED:
  - Node.js version consistency across .nvmrc, package.json, Dockerfile, workflows
  - CI anti-pattern detection (masked failures, missing cache, duplicate builds)
  - Best practice verification (timeouts, caching, artifacts, concurrency)

TRIGGER PHRASES:
  - "CI failing"
  - "workflow broken"
  - "pipeline error"
  - "GitHub Actions not working"
  - "build failed"
  - "CI not passing"
`);
}

function main(): void {
  const args = process.argv.slice(2);

  // Check for help flag
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  // Check for JSON output flag
  const jsonOutput = args.includes('--json');
  const filteredArgs = args.filter(a => a !== '--json');

  // Determine project directory
  const projectDir = filteredArgs[0]
    ? path.resolve(filteredArgs[0])
    : process.cwd();

  // Verify directory exists
  try {
    const fs = require('fs');
    if (!fs.existsSync(projectDir)) {
      console.error(`Error: Directory not found: ${projectDir}`);
      process.exit(1);
    }
  } catch (error) {
    console.error(`Error accessing directory: ${projectDir}`);
    process.exit(1);
  }

  // Generate health report
  const report: CIHealthReport = generateHealthReport(projectDir);

  // Output results
  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatReportAsMarkdown(report));
  }

  // Exit with error code if critical issues found
  if (report.criticalIssues.length > 0) {
    process.exit(1);
  }
}

main();
