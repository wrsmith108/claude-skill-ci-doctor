# CI Doctor

A Claude Code skill for diagnosing and fixing common CI/CD pipeline issues automatically.

## Installation

### As a Claude Code Skill

```bash
# Clone to your Claude skills directory
git clone https://github.com/wrsmith108/claude-skill-ci-doctor.git ~/.claude/skills/ci-doctor
```

### Standalone Usage

```bash
npx tsx scripts/index.ts [project-dir] [options]
```

## Trigger Phrases

This skill activates when you mention:
- "CI failing"
- "workflow broken"
- "pipeline error"
- "GitHub Actions not working"
- "build failed"
- "CI not passing"
- "fix CI"
- "debug pipeline"

## Capabilities

### 1. Version Consistency Checks
- Compares Node.js versions across .nvmrc, package.json, Dockerfile, and CI workflows
- Flags any mismatches that could cause build failures

### 2. CI Anti-Pattern Detection
- Command failures masked with `|| true`
- npm ci without caching configured
- Errors suppressed without documentation
- Duplicate build steps that waste resources

### 3. Workflow Validation
- Checks for common GitHub Actions configuration issues
- Validates job dependencies and artifact sharing

## Usage

```bash
# Run all CI health checks
npx tsx scripts/index.ts

# Output as JSON
npx tsx scripts/index.ts --json

# Check specific directory
npx tsx scripts/index.ts /path/to/project
```

## Output Example

```markdown
## CI Health Check

### Critical Issues
| File | Expected | Actual | Issue |
|------|----------|--------|-------|
| .github/workflows/ci.yml | 20.x | 18.x | Node version mismatch with .nvmrc |

### Warnings
| File | Line | Pattern | Fix |
|------|------|---------|-----|
| ci.yml | 42 | npm ci without cache | Add actions/setup-node with cache |

### Passed Checks
- Node.js version consistent in package.json
- No duplicate build steps detected
- Artifacts properly shared between jobs
```

## Exit Codes

- `0` - No critical issues found
- `1` - Critical issues detected

## Requirements

- Node.js 18+
- TypeScript (tsx for execution)
- Project must have .github/workflows/ directory

## Changelog

### 1.0.1 (2026-02-10)

- **Fixed**: Replaced hardcoded `~/.claude/skills/` paths with relative paths for portability across different install locations

## License

MIT

## Related Skills

- [version-sync](https://github.com/wrsmith108/claude-skill-version-sync) - Sync Node.js versions
- [flaky-test-detector](https://github.com/wrsmith108/claude-skill-flaky-test-detector) - Detect flaky tests
- [docker-optimizer](https://github.com/wrsmith108/claude-skill-docker-optimizer) - Optimize Dockerfiles
- [security-auditor](https://github.com/wrsmith108/claude-skill-security-auditor) - Security audits
