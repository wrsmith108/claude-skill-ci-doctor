import * as fs from 'fs';
import * as path from 'path';

// Types
export interface VersionInfo {
  file: string;
  version: string | null;
  line?: number;
}

export interface AntiPatternMatch {
  file: string;
  line: number;
  pattern: string;
  message: string;
  fix: string;
  content: string;
}

export interface CheckResult {
  passed: boolean;
  message: string;
  details?: string;
}

export interface CIHealthReport {
  criticalIssues: Array<{
    file: string;
    expected: string;
    actual: string;
    issue: string;
  }>;
  warnings: AntiPatternMatch[];
  passedChecks: string[];
  timestamp: string;
}

// CI Anti-Patterns to detect
export const CI_ANTI_PATTERNS = [
  {
    pattern: /\|\|\s*true/,
    message: 'Command failure being masked with || true',
    fix: 'Use continue-on-error: true with warning annotation',
  },
  {
    pattern: /npm ci(?!.*cache)/,
    message: 'npm ci without caching configured',
    fix: 'Add actions/cache or actions/setup-node with cache',
  },
  {
    pattern: /continue-on-error:\s*true(?!.*#)/,
    message: 'Errors being suppressed without documentation',
    fix: 'Add comment explaining why errors are acceptable',
  },
  {
    pattern: /npm run build[\s\S]{0,500}npm run build/,
    message: 'Duplicate build steps detected',
    fix: 'Share build artifacts between jobs',
  },
  {
    pattern: /actions\/checkout@v[12]\b/,
    message: 'Using outdated checkout action version',
    fix: 'Upgrade to actions/checkout@v4',
  },
  {
    pattern: /actions\/setup-node@v[12]\b/,
    message: 'Using outdated setup-node action version',
    fix: 'Upgrade to actions/setup-node@v4',
  },
  {
    pattern: /npm install(?!\s+--)/,
    message: 'Using npm install instead of npm ci in CI',
    fix: 'Use npm ci for reproducible builds in CI environments',
  },
  {
    pattern: /\$\{\{\s*secrets\.[A-Z_]+\s*\}\}(?!.*mask)/i,
    message: 'Secret used without explicit masking consideration',
    fix: 'Ensure secrets are not logged; use add-mask if echoing',
  },
];

/**
 * Read file safely, returning null if not found
 */
export function readFileSafe(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Get all workflow files from .github/workflows
 */
export function getWorkflowFiles(projectDir: string): string[] {
  const workflowDir = path.join(projectDir, '.github', 'workflows');

  if (!fs.existsSync(workflowDir)) {
    return [];
  }

  try {
    const files = fs.readdirSync(workflowDir);
    return files
      .filter(f => f.endsWith('.yml') || f.endsWith('.yaml'))
      .map(f => path.join(workflowDir, f));
  } catch {
    return [];
  }
}

/**
 * Extract Node.js version from various file formats
 */
export function extractNodeVersion(content: string, filename: string): string | null {
  const basename = path.basename(filename).toLowerCase();

  // .nvmrc - just the version number
  if (basename === '.nvmrc') {
    const match = content.trim().match(/^v?(\d+(?:\.\d+)?(?:\.\d+)?)/);
    return match ? match[1] : null;
  }

  // package.json - engines.node
  if (basename === 'package.json') {
    try {
      const pkg = JSON.parse(content);
      const nodeVersion = pkg.engines?.node;
      if (nodeVersion) {
        // Extract major version from ranges like ">=18.0.0", "^20.0.0", "18.x"
        const match = nodeVersion.match(/(\d+)/);
        return match ? match[1] : null;
      }
    } catch {
      return null;
    }
  }

  // Dockerfile - FROM node:version
  if (basename === 'dockerfile') {
    const match = content.match(/FROM\s+node:(\d+(?:\.\d+)?(?:\.\d+)?)/i);
    return match ? match[1].split('.')[0] : null;
  }

  // GitHub workflow - node-version
  if (basename.endsWith('.yml') || basename.endsWith('.yaml')) {
    // Look for node-version in setup-node action
    const patterns = [
      /node-version:\s*['"]?(\d+(?:\.x)?(?:\.\d+)?)/i,
      /node-version:\s*\$\{\{\s*matrix\.node\s*\}\}/i,
    ];

    for (const pattern of patterns) {
      const match = content.match(pattern);
      if (match) {
        if (match[0].includes('matrix')) {
          // Matrix version - try to find matrix definition
          const matrixMatch = content.match(/node:\s*\[([^\]]+)\]/);
          if (matrixMatch) {
            const versions = matrixMatch[1].split(',').map(v => v.trim().replace(/['"]/g, ''));
            return versions[0]?.split('.')[0] || null;
          }
        }
        return match[1]?.split('.')[0] || null;
      }
    }
  }

  return null;
}

/**
 * Check version consistency across all files
 */
export function checkVersionConsistency(projectDir: string): VersionInfo[] {
  const versions: VersionInfo[] = [];

  // Check .nvmrc
  const nvmrcPath = path.join(projectDir, '.nvmrc');
  const nvmrcContent = readFileSafe(nvmrcPath);
  if (nvmrcContent) {
    versions.push({
      file: '.nvmrc',
      version: extractNodeVersion(nvmrcContent, '.nvmrc'),
    });
  }

  // Check package.json
  const pkgPath = path.join(projectDir, 'package.json');
  const pkgContent = readFileSafe(pkgPath);
  if (pkgContent) {
    versions.push({
      file: 'package.json',
      version: extractNodeVersion(pkgContent, 'package.json'),
    });
  }

  // Check Dockerfile
  const dockerfilePath = path.join(projectDir, 'Dockerfile');
  const dockerContent = readFileSafe(dockerfilePath);
  if (dockerContent) {
    versions.push({
      file: 'Dockerfile',
      version: extractNodeVersion(dockerContent, 'Dockerfile'),
    });
  }

  // Check workflow files
  const workflowFiles = getWorkflowFiles(projectDir);
  for (const wf of workflowFiles) {
    const content = readFileSafe(wf);
    if (content) {
      const version = extractNodeVersion(content, wf);
      if (version) {
        versions.push({
          file: path.relative(projectDir, wf),
          version,
        });
      }
    }
  }

  return versions;
}

/**
 * Find version mismatches
 */
export function findVersionMismatches(versions: VersionInfo[]): Array<{
  file: string;
  expected: string;
  actual: string;
  issue: string;
}> {
  const mismatches: Array<{
    file: string;
    expected: string;
    actual: string;
    issue: string;
  }> = [];

  // Use .nvmrc as the source of truth, or the first found version
  const sourceOfTruth = versions.find(v => v.file === '.nvmrc') || versions[0];

  if (!sourceOfTruth?.version) {
    return mismatches;
  }

  const expectedVersion = sourceOfTruth.version.split('.')[0]; // Major version only

  for (const v of versions) {
    if (v.file === sourceOfTruth.file || !v.version) continue;

    const actualMajor = v.version.split('.')[0];
    if (actualMajor !== expectedVersion) {
      mismatches.push({
        file: v.file,
        expected: `${expectedVersion}.x`,
        actual: `${actualMajor}.x`,
        issue: `Node version mismatch with ${sourceOfTruth.file}`,
      });
    }
  }

  return mismatches;
}

/**
 * Scan for anti-patterns in workflow files
 */
export function scanForAntiPatterns(projectDir: string): AntiPatternMatch[] {
  const matches: AntiPatternMatch[] = [];
  const workflowFiles = getWorkflowFiles(projectDir);

  for (const wf of workflowFiles) {
    const content = readFileSafe(wf);
    if (!content) continue;

    const lines = content.split('\n');
    const relPath = path.relative(projectDir, wf);

    for (const antiPattern of CI_ANTI_PATTERNS) {
      // For multi-line patterns, check the whole content
      if (antiPattern.pattern.source.includes('[\\s\\S]')) {
        if (antiPattern.pattern.test(content)) {
          // Find approximate line number
          const match = content.match(antiPattern.pattern);
          if (match) {
            const beforeMatch = content.substring(0, content.indexOf(match[0]));
            const lineNum = beforeMatch.split('\n').length;
            matches.push({
              file: relPath,
              line: lineNum,
              pattern: antiPattern.pattern.source,
              message: antiPattern.message,
              fix: antiPattern.fix,
              content: match[0].substring(0, 50) + '...',
            });
          }
        }
      } else {
        // Check line by line for single-line patterns
        lines.forEach((line, index) => {
          if (antiPattern.pattern.test(line)) {
            matches.push({
              file: relPath,
              line: index + 1,
              pattern: antiPattern.pattern.source,
              message: antiPattern.message,
              fix: antiPattern.fix,
              content: line.trim().substring(0, 60),
            });
          }
        });
      }
    }
  }

  return matches;
}

/**
 * Run additional checks and return passed items
 */
export function runAdditionalChecks(projectDir: string): string[] {
  const passed: string[] = [];

  // Check if workflows directory exists
  const workflowDir = path.join(projectDir, '.github', 'workflows');
  if (fs.existsSync(workflowDir)) {
    passed.push('GitHub workflows directory exists');
  }

  // Check for package-lock.json (needed for npm ci)
  if (fs.existsSync(path.join(projectDir, 'package-lock.json'))) {
    passed.push('package-lock.json present for reproducible builds');
  }

  // Check for .gitignore with node_modules
  const gitignore = readFileSafe(path.join(projectDir, '.gitignore'));
  if (gitignore?.includes('node_modules')) {
    passed.push('node_modules properly gitignored');
  }

  // Check workflow files for good practices
  const workflowFiles = getWorkflowFiles(projectDir);
  for (const wf of workflowFiles) {
    const content = readFileSafe(wf);
    if (!content) continue;

    const relPath = path.relative(projectDir, wf);

    // Check for timeout configuration
    if (content.includes('timeout-minutes:')) {
      passed.push(`${relPath}: Job timeout configured`);
    }

    // Check for caching
    if (content.includes('actions/cache') || content.includes('cache:')) {
      passed.push(`${relPath}: Dependency caching configured`);
    }

    // Check for artifact usage
    if (content.includes('actions/upload-artifact') || content.includes('actions/download-artifact')) {
      passed.push(`${relPath}: Artifact sharing configured`);
    }

    // Check for concurrency control
    if (content.includes('concurrency:')) {
      passed.push(`${relPath}: Concurrency control configured`);
    }
  }

  return passed;
}

/**
 * Generate complete CI health report
 */
export function generateHealthReport(projectDir: string): CIHealthReport {
  // Check version consistency
  const versions = checkVersionConsistency(projectDir);
  const versionMismatches = findVersionMismatches(versions);

  // Scan for anti-patterns
  const antiPatterns = scanForAntiPatterns(projectDir);

  // Run additional checks
  const passedChecks = runAdditionalChecks(projectDir);

  // Add passed version checks
  if (versions.length > 0 && versionMismatches.length === 0) {
    passedChecks.unshift('Node.js versions consistent across all files');
  }

  return {
    criticalIssues: versionMismatches,
    warnings: antiPatterns,
    passedChecks,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Format report as markdown
 */
export function formatReportAsMarkdown(report: CIHealthReport): string {
  const lines: string[] = ['## CI Health Check', ''];

  // Critical Issues
  lines.push('### Critical Issues');
  if (report.criticalIssues.length === 0) {
    lines.push('No critical issues found.', '');
  } else {
    lines.push('| File | Expected | Actual | Issue |');
    lines.push('|------|----------|--------|-------|');
    for (const issue of report.criticalIssues) {
      lines.push(`| ${issue.file} | ${issue.expected} | ${issue.actual} | ${issue.issue} |`);
    }
    lines.push('');
  }

  // Warnings
  lines.push('### Warnings');
  if (report.warnings.length === 0) {
    lines.push('No anti-patterns detected.', '');
  } else {
    lines.push('| File | Line | Pattern | Fix |');
    lines.push('|------|------|---------|-----|');
    for (const warning of report.warnings) {
      lines.push(`| ${warning.file} | ${warning.line} | ${warning.message} | ${warning.fix} |`);
    }
    lines.push('');
  }

  // Passed Checks
  lines.push('### Passed Checks');
  if (report.passedChecks.length === 0) {
    lines.push('No checks passed (no CI configuration found).', '');
  } else {
    for (const check of report.passedChecks) {
      lines.push(`- ${check}`);
    }
    lines.push('');
  }

  lines.push(`---`);
  lines.push(`*Report generated: ${report.timestamp}*`);

  return lines.join('\n');
}
