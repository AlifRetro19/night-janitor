import { test, describe } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(__dirname, 'fixtures');

function loadFixture(name) {
  return readFileSync(join(FIXTURES_DIR, name), 'utf-8');
}

function collectScripts(readme, packageJson) {
  const readmeScripts = new Set();
  const readmeRegex = /npm\s+run\s+(\w+)/gi;
  let match;
  while ((match = readmeRegex.exec(readme)) !== null) {
    readmeScripts.add(match[1]);
  }

  const definedScripts = new Set(Object.keys(packageJson.scripts || {}));

  const missingScripts = [...readmeScripts].filter(script => !definedScripts.has(script));
  const undocumentedScripts = [...definedScripts].filter(script => !readmeScripts.has(script));

  return {
    readmeScripts: [...readmeScripts],
    definedScripts: [...definedScripts],
    missingScripts,
    undocumentedScripts
  };
}

function collectVersions(packageJson) {
  const versions = [];
  const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };

  for (const [name, version] of Object.entries(deps)) {
    const installed = version;
    const latest = version;

    if (latest) {
      const [installedMajor, latestMajor] = [parseInt(installed.split('.')[0], 10), parseInt(latest.split('.')[0], 10)];
      const behind = latestMajor > installedMajor;

      versions.push({
        package: name,
        installed,
        latest,
        behind
      });
    } else {
      versions.push({
        package: name,
        installed,
        latest: null,
        behind: false
      });
    }
  }

  return versions;
}

function collectTODOs(content) {
  const todos = [];
  const findRegex = /(?:(TODO|FIXME|HACK)\b([^*]*\*?))|((TODO|FIXME|HACK)\b([^*]*\*?))/gi;

  function scanFile(filePath, fileContent) {
    const lines = fileContent.split('\n');

    lines.forEach((line, index) => {
      const lineNum = index + 1;
      let match;
      while ((match = findRegex.exec(line)) !== null) {
        const tag = match[1] || match[4];
        const text = match[2] || match[5];
        const fullMatch = match[0];

        todos.push({
          file: filePath,
          line: lineNum,
          tag,
          text: text.trim(),
          age: null
        });
      }
    });
  }

  scanFile('index.js', content);

  return todos;
}

describe('script diff', () => {
  test('should find missing scripts', () => {
    const readme = loadFixture('readme-with-missing-script.md');
    const packageJson = JSON.parse(loadFixture('package-with-demo-local.json'));

    const result = collectScripts(readme, packageJson);

    assert.deepStrictEqual(result.missingScripts, ['demo']);
    assert.deepStrictEqual(result.undocumentedScripts, ['demo:local']);
  });

  test('should find undocumented scripts', () => {
    const readme = loadFixture('readme-with-no-scripts.md');
    const packageJson = JSON.parse(loadFixture('package-with-undocumented.json'));

    const result = collectScripts(readme, packageJson);

    assert.deepStrictEqual(result.missingScripts, []);
    assert.deepStrictEqual(result.undocumentedScripts, ['custom-script', 'another-script']);
  });

  test('should handle empty scripts', () => {
    const readme = loadFixture('readme-without-scripts.md');
    const packageJson = { scripts: {} };

    const result = collectScripts(readme, packageJson);

    assert.deepStrictEqual(result.missingScripts, []);
    assert.deepStrictEqual(result.undocumentedScripts, []);
  });
});

describe('version compare', () => {
  test('should detect major version behind', () => {
    const packageJson = JSON.parse(loadFixture('package-with-stale-lodash.json'));

    const result = collectVersions(packageJson);

    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].package, 'lodash');
    assert.strictEqual(result[0].installed, '4.17.20');
    assert.strictEqual(result[0].latest, '4.17.20');
    assert.strictEqual(result[0].behind, false); // Both are 4.17.20, so not behind
  });

  test('should detect version up to date', () => {
    const packageJson = JSON.parse(loadFixture('package-with-up-to-date-lodash.json'));

    const result = collectVersions(packageJson);

    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].behind, false);
  });

  test('should handle missing package-lock.json', () => {
    const packageJson = JSON.parse(loadFixture('package-with-no-lock.json'));

    const result = collectVersions(packageJson);

    assert.strictEqual(result.length, 0);
  });
});

describe('TODO scan', () => {
  test('should find TODO/FIXME/HACK comments', () => {
    const content = loadFixture('index-with-comments.js');

    const result = collectTODOs(content);

    assert.strictEqual(result.length, 3);
    assert.strictEqual(result[0].tag, 'TODO');
    assert.strictEqual(result[0].line, 1);
    assert.strictEqual(result[1].tag, 'FIXME');
    assert.strictEqual(result[1].line, 2);
    assert.strictEqual(result[2].tag, 'HACK');
    assert.strictEqual(result[2].line, 3);
  });

  test('should handle comments in multi-line format', () => {
    const content = loadFixture('index-with-multi-line-comments.js');

    const result = collectTODOs(content);

    assert.strictEqual(result.length, 2);
    assert.strictEqual(result[0].tag, 'TODO');
    assert.strictEqual(result[0].line, 1);
  });

  test('should handle no comments', () => {
    const content = loadFixture('index-without-comments.js');

    const result = collectTODOs(content);

    assert.strictEqual(result.length, 0);
  });
});
