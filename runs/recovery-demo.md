# Night Janitor Report

## Summary

- **High severity**: 1 (broken commands)
- **Medium severity**: 1 (stale dependencies)
- **Low severity**: 3 (TODO/FIXME/HACK debt)
- **New findings this pass**: 0

## High Severity Issues

### Broken Commands

- Missing script: npm run demo

### Repair Suggestions

- Add the missing scripts to package.json
- Update README.md to reference the correct script names

## Medium Severity Issues

### Stale Dependencies

- lodash 4.17.20 is behind latest 4.18.1

### Repair Suggestions

- Update to the latest version of lodash
- Run `npm update` or `npm install <package>@latest`

## Low Severity Issues

### TODO/FIXME/HACK Debt

- TODO /home/hatch/workspace/nightshift/repo/sample-service/src/index.js:5: Add authentication middleware
- TODO /home/hatch/workspace/nightshift/repo/sample-service/src/index.js:6: Implement rate limiting for API endpoints
- FIXME /home/hatch/workspace/nightshift/repo/sample-service/src/index.js:17: Add graceful shutdown handling

### Repair Suggestions

- Prioritize and fix the TODO/FIXME comments
- Consider adding a TODO cleanup policy

## First/Last Seen

- missing:demo: 12/17/2026, 8:39:25 PM → 12/18/2026, 11:34:00 AM
- todo:/home/hatch/workspace/nightshift/repo/sample-service/src/index.js:5:TODO: 12/17/2026, 8:39:25 PM → 12/18/2026, 11:34:00 AM
- todo:/home/hatch/workspace/nightshift/repo/sample-service/src/index.js:6:TODO: 12/17/2026, 8:39:25 PM → 12/18/2026, 11:34:00 AM
- todo:/home/hatch/workspace/nightshift/repo/sample-service/src/index.js:17:FIXME: 12/17/2026, 8:39:25 PM → 12/18/2026, 11:34:00 AM
- version:lodash: 12/17/2026, 11:08:40 PM → 12/18/2026, 11:34:00 AM
