#!/usr/bin/env node

import { AgentWorkflowRunner, OmegaRuntime, ChatCompletionsCompatibleProvider } from '@future-agi/omega-core';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Configuration
const NIGHT_MODEL = process.env.NIGHT_MODEL || 'qwen2.5:3b';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const SHIFT_HOURS = Number.parseInt(process.env.SHIFT_HOURS || '6', 10);
const SHIFT_INTERVAL_MIN = Number.parseInt(process.env.SHIFT_INTERVAL_MIN || '15', 10);

// Runtime setup
function createRuntime() {
  const runtime = new OmegaRuntime({ providerRegistry: { default: createProvider() } });
  return runtime;
}

// Helper function to create provider based on model type
function createProvider() {
  return NIGHT_MODEL.startsWith('gemini:')
    ? new ChatCompletionsCompatibleProvider({
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        apiKey: GEMINI_API_KEY || 'dummy',
        defaultModel: NIGHT_MODEL.replace('gemini:', ''),
        timeout: 30000
      })
    : new ChatCompletionsCompatibleProvider({
        baseUrl: 'http://127.0.0.1:11434/v1',
        apiKey: 'dummy',
        model: NIGHT_MODEL.replace('ollama:', '').split(':')[0],
        timeout: 30000
      });
}

// Deterministic evidence collectors
// Pure synchronous script analysis logic
export function collectScripts(readme, packageJson) {
  // Extract scripts from README (npm run X)
  const readmeScripts = new Set();
  const readmeRegex = /npm\s+run\s+(\w+)/gi;
  let match;
  while ((match = readmeRegex.exec(readme)) !== null) {
    readmeScripts.add(match[1]);
  }

  // Get defined scripts from package.json
  const definedScripts = new Set(Object.keys(packageJson.scripts || {}));

  // Find missing scripts
  const missingScripts = [...readmeScripts].filter(script => !definedScripts.has(script));

  // Find undocumented scripts
  const undocumentedScripts = [...definedScripts].filter(script => !readmeScripts.has(script));

  return {
    readmeScripts: [...readmeScripts],
    definedScripts: [...definedScripts],
    missingScripts,
    undocumentedScripts
  };
}

// Async version that reads from disk
async function collectScriptsForDir(targetDir) {
  const readmePath = join(targetDir, 'README.md');
  const packageJsonPath = join(targetDir, 'package.json');

  const readme = await readFile(readmePath);
  const packageJson = JSON.parse(await readFile(packageJsonPath));

  return collectScripts(readme, packageJson);
}

async function collectVersions(targetDir) {
  const packageJsonPath = join(targetDir, 'package.json');
  const packageLockPath = join(targetDir, 'package-lock.json');
  const packageJson = JSON.parse(await readFile(packageJsonPath));
  const lockfile = packageLockPath && (await exists(packageLockPath)) ? JSON.parse(await readFile(packageLockPath)) : null;

  const versions = [];
  const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };

  for (const [name, version] of Object.entries(deps)) {
    const installed = version;
    let latest = null;

    // Retry fetching latest version from npm registry up to 3 times
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(`https://registry.npmjs.org/${name}/latest`, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(10000)
        });

        if (response.ok) {
          const data = await response.json();
          latest = data.version;
          break; // Success, exit retry loop
        }
      } catch (error) {
        lastError = error;
        if (attempt < 3) {
          // Wait 1 second before retry
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
    }

    // Use lockfile version as fallback only after all attempts fail
    if (!latest) {
      console.error(`Failed to fetch latest version for ${name} from npm registry after 3 attempts. Using lockfile version.`);
      latest = lockfile?.packages?.[`node_modules/${name}`]?.version || null;
    }

    if (latest) {
      const installedParts = installed.split('.').map(p => Number.parseInt(p, 10));
      const latestParts = latest.split('.').map(p => Number.parseInt(p, 10));
      const behind = installedParts[0] < latestParts[0] || (installedParts[0] === latestParts[0] && installedParts[1] < latestParts[1]) || (installedParts[0] === latestParts[0] && installedParts[1] === latestParts[1] && installedParts[2] < latestParts[2]);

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

async function collectTODOs(targetDir) {
  const todos = [];
  const findRegex = /(?:(TODO|FIXME|HACK)\b([^*]*\*?))|((TODO|FIXME|HACK)\b([^*]*\*?))/gi;

  async function scanFile(filePath, content) {
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;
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
          age: await getCommentAge(filePath, lineNum)
        });
      }
    }
  }

  // Scan source files
  const srcPath = join(targetDir, 'src');
  if ((await exists(srcPath))) {
    const files = await getFiles(srcPath, ['js', 'ts']);
    for (const file of files) {
      const content = await readFile(file);
      await scanFile(file, content);
    }
  }

  return todos;
}

// Utility functions
async function readFile(path) {
  const fs = await import('node:fs/promises');
  return fs.readFile(path, 'utf-8');
}

async function exists(path) {
  const fs = await import('node:fs/promises');
  return fs.access(path).then(() => true).catch(() => false);
}

async function getFiles(dir, exts) {
  const fs = await import('node:fs/promises');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      files.push(...await getFiles(join(dir, entry.name), exts));
    } else if (exts.includes(entry.name.split('.').pop())) {
      files.push(join(dir, entry.name));
    }
  }

  return files;
}

async function getCommentAge(filePath, lineNum) {
  try {
    const { execSync } = await import('node:child_process');
    const { stdout } = execSync(`git blame -L ${lineNum},${lineNum} ${filePath}`, { encoding: 'utf-8' });
    const match = stdout.match(/^\d+\s+(\d{4}-\d{2}-\d{2})/);
    if (match) {
      const date = new Date(match[1]);
      const now = new Date();
      const diffMs = now - date;
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      return diffDays;
    }
  } catch {
    // Git not available or error
  }
  return null;
}

// Load findings state
async function loadFindings() {
  const path = join(__dirname, 'state', 'findings.json');
  if (await exists(path)) {
    return JSON.parse(await readFile(path));
  }
  return {};
}

// Save findings state
async function saveFindings(findings) {
  const fs = await import('node:fs/promises');
  const dir = join(__dirname, 'state');
  await fs.mkdir(dir, { recursive: true });

  const path = join(__dirname, 'state', 'findings.json');
  const tempPath = path + '.tmp';
  await fs.writeFile(tempPath, JSON.stringify(findings, null, 2), 'utf-8');
  await fs.rename(tempPath, path);
}

// Retry wrapper for Ollama 500 responses and timeout errors
async function callWithRetry(fn, maxRetries = 2, delayMs = 10000) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      const code = error.cause?.code || error.code || '';
      if (code === 'UND_ERR_HEADERS_TIMEOUT' ||
          code === 'UND_ERR_BODY_TIMEOUT' ||
          code === 'UND_ERR_CONNECT_TIMEOUT' ||
          code === 'UND_ERR_SOCKET' ||
          code === 'ECONNREFUSED' ||
          code === 'ECONNRESET' ||
          code === 'ETIMEDOUT' ||
          error.message.includes('ECONNREFUSED') ||
          error.message.includes('500') ||
          error.message.includes('UND_ERR_HEADERS_TIMEOUT') ||
          error.message.includes('UND_ERR_BODY_TIMEOUT')) {
        if (i < maxRetries - 1) {
          const waitMs = Array.isArray(delayMs) ? (delayMs[i] ?? delayMs[delayMs.length - 1]) : delayMs;
          console.log(`Retry ${i + 1}/${maxRetries} after ${waitMs}ms...`);
          await new Promise(resolve => setTimeout(resolve, waitMs));
          continue;
        }
      }
      throw error;
    }
  }
  throw new Error('Max retries exceeded');
}

// LLM fetch wrapper with retry and token limits
async function callLLM(model, systemPrompt, userPrompt, maxTokens = 400) {
  const prompt = `${systemPrompt}\n\n${userPrompt}`;

  return callWithRetry(async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 900000); // 15 minutes timeout for slow local generations

    try {
      const response = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: NIGHT_MODEL.replace('ollama:', ''),
          messages: [{ role: 'user', content: prompt }],
          stream: true,
          max_tokens: maxTokens
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Ollama API error (${response.status}): ${errorText}`);
      }

      let content = '';
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Keep the last incomplete line in buffer

        for (const line of lines) {
          if (line.trim() === '' || line.trim() === 'data: [DONE]') {
            continue;
          }

          if (line.startsWith('data: ')) {
            let data = null;
            try {
              data = JSON.parse(line.slice(6));
            } catch (e) {
              // Ignore parse errors for non-JSON lines
            }
            if (data && data.error) {
              throw new Error(`Ollama error: ${data.error}`);
            }
            if (data && data.choices && data.choices.length > 0 && data.choices[0].delta?.content) {
              content += data.choices[0].delta.content;
            }
          }
        }
      }

      // Process any remaining buffered line after stream ends
      if (buffer.trim() !== '' && buffer.trim() !== 'data: [DONE]') {
        if (buffer.startsWith('data: ')) {
          let data = null;
          try {
            data = JSON.parse(buffer.slice(6));
          } catch (e) {
            // Ignore parse errors for non-JSON lines
          }
          if (data && data.error) {
            throw new Error(`Ollama error: ${data.error}`);
          }
          if (data && data.choices && data.choices.length > 0 && data.choices[0].delta?.content) {
            content += data.choices[0].delta.content;
          }
        }
      }

      if (!content) {
        throw new Error('Ollama response has no choices array');
      }

      return content;
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  }, 3, [10000, 30000]);
}

// LLM agents
async function inspectorAgent(evidence, provider) {
  const systemPrompt = `You are the Inspector agent. Analyze this evidence and explain each finding in 1-2 plain sentences.`;

  const userPrompt = `Evidence:
- Missing scripts: ${JSON.stringify(evidence.scripts.missingScripts)}
- Undocumented scripts: ${JSON.stringify(evidence.scripts.undocumentedScripts)}
- Stale dependencies: ${JSON.stringify(evidence.versions)}
- TODO/FIXME/HACK comments: ${JSON.stringify(evidence.todos)}

For each category, explain what it means and why it matters.`;

  return callLLM(systemPrompt, userPrompt, 400);
}

async function reviewerAgent(inspectorExplanation, evidence, provider) {
  const systemPrompt = `You are the Reviewer agent. Check the Inspector's explanation against the raw evidence and flag anything unsupported or overstated.`;

  const userPrompt = `Evidence:
- Missing scripts: ${JSON.stringify(evidence.scripts.missingScripts)}
- Undocumented scripts: ${JSON.stringify(evidence.scripts.undocumentedScripts)}
- Stale dependencies: ${JSON.stringify(evidence.versions)}
- TODO/FIXME/HACK comments: ${JSON.stringify(evidence.todos)}

Inspector's explanation:
${inspectorExplanation}

Your task:
1. Verify each claim is supported by the evidence
2. Flag unsupported or overstated claims
3. Only annotate, never rewrite the factual evidence (scripts, versions, file:line)

Return your review in this format:
- [ok]: claim is supported
- [flag]: claim is unsupported or overstated, with explanation`;

  return callLLM(systemPrompt, userPrompt, 300);
}

function reporterAgent(evidence, inspectorExplanation, review, findings) {
  // Count findings by severity
  const high = evidence.scripts?.missingScripts?.length || 0;
  const medium = evidence.versions?.filter(v => v.behind).length || 0;
  const low = evidence.todos?.length || 0;

  // Group findings by type
  const missingScripts = (evidence.scripts?.missingScripts || []).map(s => ({ key: `missing:${s}`, file: 'README.md', line: null, description: `Missing script: npm run ${s}` }));
  const staleVersions = (evidence.versions || []).filter(v => v.behind).map(v => ({ key: `version:${v.package}`, file: 'package.json', line: null, package: v.package, description: `${v.package} ${v.installed} is behind latest ${v.latest}` }));
  const todos = (evidence.todos || []).map(t => {
    const text = t.text.replace(/^[:\s]+/, ''); // Strip leading colon and whitespace
    return {
      key: `todo:${t.file}:${t.line}:${t.tag}`,
      file: t.file,
      line: t.line,
      description: `${t.tag} ${t.file}:${t.line}: ${text}`
    };
  });

  const allFindings = [...missingScripts, ...staleVersions, ...todos];

  // Check first/last seen
  const newFindings = [];
  for (const finding of allFindings) {
    if (!findings[finding.key]) {
      findings[finding.key] = { firstSeen: new Date().toISOString() };
      newFindings.push(finding);
    }
    findings[finding.key].lastSeen = new Date().toISOString();
  }
  saveFindings(findings).catch(error => {
    console.error('Failed to save findings:', error);
  });

  // Generate markdown report
  let report = `# Night Janitor Report\n\n`;
  report += `## Summary\n\n`;
  report += `- **High severity**: ${high} (broken commands)\n`;
  report += `- **Medium severity**: ${medium} (stale dependencies)\n`;
  report += `- **Low severity**: ${low} (TODO/FIXME/HACK debt)\n`;
  report += `- **New findings this pass**: ${newFindings.length}\n\n`;

  if (high > 0) {
    report += `## High Severity Issues\n\n`;
    report += `### Broken Commands\n\n`;
    for (const finding of missingScripts) {
      report += `- ${renderFindingDescription(finding)}\n`;
    }
    report += `\n### Repair Suggestions\n\n`;
    report += `- Add the missing scripts to package.json\n`;
    report += `- Update README.md to reference the correct script names\n\n`;
  }

  if (medium > 0) {
    report += `## Medium Severity Issues\n\n`;
    report += `### Stale Dependencies\n\n`;
    for (const finding of staleVersions) {
      report += `- ${renderFindingDescription(finding)}\n`;
    }
    report += `\n### Repair Suggestions\n\n`;
    report += `- Update to the latest version of ${staleVersions.map(v => v.package).join(', ')}\n`;
    report += `- Run \`npm update\` or \`npm install <package>@latest\`\n\n`;
  }

  if (low > 0) {
    report += `## Low Severity Issues\n\n`;
    report += `### TODO/FIXME/HACK Debt\n\n`;
    for (const finding of todos) {
      report += `- ${renderFindingDescriptionWithAge(finding)}\n`;
    }
    report += `\n### Repair Suggestions\n\n`;
    report += `- Prioritize and fix the TODO/FIXME comments\n`;
    report += `- Consider adding a TODO cleanup policy\n\n`;
  }

  report += `## First/Last Seen\n\n`;
  for (const [key, dates] of Object.entries(findings)) {
    report += `- ${key}: ${new Date(dates.firstSeen).toLocaleString()} → ${new Date(dates.lastSeen).toLocaleString()}\n`;
  }

  return report;
}

// Main workflow
async function runPass(runId, targetDir, checkpoint = null) {
  const targetDirAbs = join(process.cwd(), targetDir);
  console.log(`Starting pass ${runId}...`);

  // Create runtime and provider
  const runtime = createRuntime();
  const provider = createProvider();

  // Collect evidence
  console.log('Collecting evidence...');
  const scripts = await collectScriptsForDir(targetDirAbs);
  const versions = await collectVersions(targetDirAbs);
  const todos = await collectTODOs(targetDirAbs);

  console.log(`  - Found ${scripts.missingScripts.length} missing scripts`);
  console.log(`  - Found ${scripts.undocumentedScripts.length} undocumented scripts`);
  console.log(`  - Found ${versions.length} dependencies`);
  console.log(`  - Found ${todos.length} TODO/FIXME/HACK comments`);

  // Write evidence checkpoint
  await writeCheckpoint(runId, 'evidence', { scripts, versions, todos });

  // Load findings state
  const findings = await loadFindings();

  // Inspector
  console.log('Running Inspector agent...');
  const inspectorExplanation = await inspectorAgent({ scripts, versions, todos }, provider);

  // Write inspector checkpoint
  await writeCheckpoint(runId, 'inspector', { inspectorExplanation });

  // Reviewer
  console.log('Running Reviewer agent...');
  const review = await reviewerAgent(inspectorExplanation, { scripts, versions, todos }, provider);

  // Write reviewer checkpoint
  await writeCheckpoint(runId, 'reviewer', { review });

  // Reporter
  console.log('Generating report...');
  const report = reporterAgent({ scripts, versions, todos }, inspectorExplanation, review, findings);

  // Write outputs
  const runDir = join(__dirname, 'runs');
  const fs = await import('node:fs/promises');
  await fs.mkdir(runDir, { recursive: true });

  const reportPath = join(runDir, `${runId}.md`);
  await fs.writeFile(reportPath, report, 'utf-8');

  console.log(`Report written to ${reportPath}`);

  // Write final checkpoint
  await writeCheckpoint(runId, 'report', { scripts, versions, todos, inspectorExplanation, review, report });

  // Drill pause
  if (process.env.PAUSE_FOR_DRILL === '1') {
    console.log('DRILL PAUSE: 30 seconds to kill the process...');
    await new Promise(resolve => setTimeout(resolve, 30000));
  }

  return { scripts, versions, todos, inspectorExplanation, review, report };
}

// Atomic checkpoint writer
async function writeCheckpoint(runId, step, data) {
  const runDir = join(__dirname, 'runs');
  const fs = await import('node:fs/promises');
  const timestamp = new Date().toISOString();

  const checkpointPath = join(runDir, `${runId}.${step}.json`);
  const eventLogPath = join(runDir, `${runId}.jsonl`);

  // Write checkpoint atomically
  await fs.writeFile(`${checkpointPath}.tmp`, JSON.stringify({ timestamp, runId, step, ...data }), 'utf-8')
    .then(() => fs.rename(`${checkpointPath}.tmp`, checkpointPath));

  // Append to event log
  await fs.appendFile(eventLogPath, JSON.stringify({ timestamp, event: step, runId }) + '\n', 'utf-8');

  console.log(`Checkpoint written: ${runId}.${step}.json`);
}

// Helper function to write report section
function writeReportSection(report, title, content, suggestions = []) {
  report += `## ${title}\n\n`;
  for (const item of content) {
    report += `- ${item}\n`;
  }
  if (suggestions.length > 0) {
    report += `\n### Repair Suggestions\n\n`;
    for (const suggestion of suggestions) {
      report += `- ${suggestion}\n`;
    }
  }
  report += `\n`;
}

// Helper function to render finding descriptions
function renderFindingDescription(finding) {
  return finding.description;
}

// Helper function to render finding descriptions with age
function renderFindingDescriptionWithAge(finding) {
  const age = finding.age ? ` (${finding.age} days old)` : '';
  return `${finding.description}${age}`;
}

// Resume workflow from checkpoint
async function resumePass(runId, targetDir) {
  const runDir = join(__dirname, 'runs');
  const fs = await import('node:fs/promises');

  // Read event log to determine completed steps
  const eventLogPath = join(runDir, `${runId}.jsonl`);
  const eventLog = [];
  if (await exists(eventLogPath)) {
    const logContent = await readFile(eventLogPath);
    const lines = logContent.split('\n');
    for (const line of lines) {
      if (line.trim()) {
        eventLog.push(JSON.parse(line));
      }
    }
  }

  // Determine which steps were completed
  const completedSteps = new Set(eventLog.filter(e => e.event && e.event !== 'report').map(e => e.event));

  console.log(`Completed steps:`, Array.from(completedSteps));

  // Create runtime and provider
  const runtime = createRuntime();
  const provider = createProvider();

  // Load findings state
  const findings = await loadFindings();

  // Check if evidence was collected
  let scripts, versions, todos;
  const evidenceCheckpointPath = join(runDir, `${runId}.evidence.json`);
  if (await exists(evidenceCheckpointPath)) {
    console.log('Evidence checkpoint found, loading...');
    const evidenceCheckpoint = await loadCheckpoint(runId, 'evidence');
    if (evidenceCheckpoint) {
      scripts = evidenceCheckpoint.scripts;
      versions = evidenceCheckpoint.versions;
      todos = evidenceCheckpoint.todos;
      console.log(`  - Found ${scripts.missingScripts.length} missing scripts`);
      console.log(`  - Found ${scripts.undocumentedScripts.length} undocumented scripts`);
      console.log(`  - Found ${versions.length} dependencies`);
      console.log(`  - Found ${todos.length} TODO/FIXME/HACK comments`);
    } else {
      console.log('Evidence checkpoint corrupted, collecting evidence...');
      scripts = await collectScriptsForDir(join(process.cwd(), targetDir));
      versions = await collectVersions(join(process.cwd(), targetDir));
      todos = await collectTODOs(join(process.cwd(), targetDir));

      console.log(`  - Found ${scripts.missingScripts.length} missing scripts`);
      console.log(`  - Found ${scripts.undocumentedScripts.length} undocumented scripts`);
      console.log(`  - Found ${versions.length} dependencies`);
      console.log(`  - Found ${todos.length} TODO/FIXME/HACK comments`);

      await writeCheckpoint(runId, 'evidence', { scripts, versions, todos });
    }
  } else {
    console.log('Collecting evidence...');
    scripts = await collectScriptsForDir(join(process.cwd(), targetDir));
    versions = await collectVersions(join(process.cwd(), targetDir));
    todos = await collectTODOs(join(process.cwd(), targetDir));

    console.log(`  - Found ${scripts.missingScripts.length} missing scripts`);
    console.log(`  - Found ${scripts.undocumentedScripts.length} undocumented scripts`);
    console.log(`  - Found ${versions.length} dependencies`);
    console.log(`  - Found ${todos.length} TODO/FIXME/HACK comments`);

    await writeCheckpoint(runId, 'evidence', { scripts, versions, todos });
  }

  // Inspector - only run if not completed
  let inspectorExplanation;
  if (!completedSteps.has('inspector')) {
    console.log('Running Inspector agent...');
    inspectorExplanation = await inspectorAgent({ scripts, versions, todos }, provider);
    await writeCheckpoint(runId, 'inspector', { inspectorExplanation });
  } else {
    const inspectorCheckpoint = await loadCheckpoint(runId, 'inspector');
    if (inspectorCheckpoint) {
      inspectorExplanation = inspectorCheckpoint.inspectorExplanation;
    } else {
      console.log('Inspector checkpoint missing, running Inspector agent...');
      inspectorExplanation = await inspectorAgent({ scripts, versions, todos }, provider);
      await writeCheckpoint(runId, 'inspector', { inspectorExplanation });
    }
  }

  // Reviewer - only run if not completed
  let review;
  if (!completedSteps.has('reviewer')) {
    console.log('Running Reviewer agent...');
    review = await reviewerAgent(inspectorExplanation, { scripts, versions, todos }, provider);
    await writeCheckpoint(runId, 'reviewer', { review });
  } else {
    const reviewerCheckpoint = await loadCheckpoint(runId, 'reviewer');
    if (reviewerCheckpoint) {
      review = reviewerCheckpoint.review;
    } else {
      console.log('Reviewer checkpoint missing, running Reviewer agent...');
      review = await reviewerAgent(inspectorExplanation, { scripts, versions, todos }, provider);
      await writeCheckpoint(runId, 'reviewer', { review });
    }
  }

  // Reporter - always run
  console.log('Generating report...');
  const report = reporterAgent({ scripts, versions, todos }, inspectorExplanation, review, findings);

  // Write outputs
  const reportPath = join(runDir, `${runId}.md`);
  await fs.writeFile(reportPath, report, 'utf-8');

  console.log(`Report written to ${reportPath}`);

  // Write final checkpoint
  await writeCheckpoint(runId, 'report', { scripts, versions, todos, inspectorExplanation, review, report });
}

// Helper function to load checkpoint
async function loadCheckpoint(runId, step) {
  const runDir = join(__dirname, 'runs');
  const checkpointPath = join(runDir, `${runId}.${step}.json`);

  try {
    const content = await readFile(checkpointPath);
    return JSON.parse(content);
  } catch (error) {
    // Checkpoint missing or corrupted - treat as not completed
    return null;
  }
}

// CLI
async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.error('Usage: node shift.mjs <start|resume> <run-id> [target-dir]');
    console.error('  start <run-id> [target-dir] - Start a new inspection pass');
    console.error('  resume <run-id> - Resume from last checkpoint');
    console.error('  Default target-dir: ./sample-service');
    process.exit(1);
  }

  const command = args[0];
  const runId = args[1];
  const targetDir = args[2] || './sample-service';

  if (command === 'start') {
    if (!runId) {
      console.error('Error: run-id is required for start command');
      process.exit(1);
    }
    await runPass(runId, targetDir);
  } else if (command === 'resume') {
    if (!runId) {
      console.error('Error: run-id is required for resume command');
      process.exit(1);
    }
    await resumePass(runId, targetDir);
  } else {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
