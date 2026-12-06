import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { access, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, '..');
const require = createRequire(path.join(frontend, 'package.json'));
const { chromium } = require('@playwright/test');
const [baselineBuild, candidateBuild, outputPath] = process.argv.slice(2);
if (![baselineBuild, candidateBuild, outputPath].every(Boolean)) {
  throw new Error('Usage: node frontend/e2e/measure-2024-crop-options.mjs <2024-build> <current-build> <output.json>');
}

const baselineSha = 'ffc2bf5567ff399e08bc3771087287afac82341b';
const candidateSha = '76796c2646df495c0e523ef64fa31107321ba310';
const fixture = {
  authenticated: { is_authenticated: true, username: 'fixture-user', user_id: 5 },
  capabilities: { soil: { available: true }, prediction: { available: true }, detection: { available: true } },
  crops: ['감자', '고구마', '양파'],
  regions: ['강원특별자치도 춘천시'],
};
const mime = {
  '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.js': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf',
};

async function startStaticServer(buildPath) {
  const root = path.resolve(buildPath);
  await access(path.join(root, 'index.html'));
  const server = createServer(async (request, response) => {
    const urlPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const candidate = path.resolve(root, `.${urlPath}`);
    let file = candidate.startsWith(`${root}${path.sep}`) ? candidate : path.join(root, 'index.html');
    try {
      if (!(await stat(file)).isFile()) file = path.join(root, 'index.html');
    } catch {
      file = path.join(root, 'index.html');
    }
    response.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

async function measureFlow({ origin, routePath, legacy, browser, repetition }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  let cropRequests = 0;
  if (legacy) {
    await page.addInitScript(() => localStorage.setItem('isLoggedIn', 'true'));
  }
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost' && url.port === '8000') {
      const { pathname } = url;
      if (pathname === '/login/auth_check/') {
        return route.fulfill({ json: fixture.authenticated });
      }
      if (pathname === '/api/capabilities/') {
        return route.fulfill({ json: fixture.capabilities });
      }
      if (pathname === '/prediction/get_crop_names/') {
        cropRequests += 1;
        return route.fulfill({ json: { crop_names: fixture.crops } });
      }
      if (pathname === '/prediction/get_region_names/') {
        return route.fulfill({ json: { region_names: fixture.regions } });
      }
      return route.fulfill({ json: {} });
    }
    if (url.origin !== origin) return route.abort();
    return route.continue();
  });

  try {
    await page.goto(`${origin}${routePath}`, { waitUntil: 'networkidle' });
    await page.getByPlaceholder('재배 면적 (평)').fill('100');
    await page.getByPlaceholder('지역 선택').click();
    await page.getByText(fixture.regions[0], { exact: true }).click();
    const cropSelect = page.getByRole('combobox');
    const addCrop = async (crop) => {
      await cropSelect.fill(crop);
      await page.getByRole('option', { name: crop }).click();
      await page.getByPlaceholder('ex) 0.5, 1').fill('0.5');
      await page.getByRole('button', { name: /추가하기/ }).click();
    };

    const initialLookupRequests = cropRequests;
    await addCrop('감자');
    await page.getByText('1. 작물: 감자').waitFor();
    const afterFirstAdd = cropRequests;
    await page.getByText('1. 작물: 감자').locator('..').locator('..').locator('svg').click();
    await addCrop('고구마');
    await page.getByText('1. 작물: 고구마').waitFor();

    return {
      repetition,
      freshBrowserContext: true,
      initialLookupRequests,
      firstAdditionDelta: afterFirstAdd - initialLookupRequests,
      secondAdditionAfterRemovalDelta: cropRequests - afterFirstAdd,
      totalCropOptionRequests: cropRequests,
    };
  } finally {
    await context.close();
  }
}

function summarize(runs) {
  const totals = runs.map((run) => run.totalCropOptionRequests);
  const sorted = [...totals].sort((a, b) => a - b);
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  return {
    initialLookupMedian: median(runs.map((run) => run.initialLookupRequests)),
    firstAdditionDeltaMedian: median(runs.map((run) => run.firstAdditionDelta)),
    secondAdditionAfterRemovalDeltaMedian: median(runs.map((run) => run.secondAdditionAfterRemovalDelta)),
    totalMedian: median(totals),
    totalRange: [sorted[0], sorted.at(-1)],
  };
}

const baselineServer = await startStaticServer(baselineBuild);
const candidateServer = await startStaticServer(candidateBuild);
const browser = await chromium.launch({ headless: true });
const baselineRuns = [];
const candidateRuns = [];
try {
  for (let repetition = 1; repetition <= 5; repetition += 1) {
    const baselineFlow = { origin: baselineServer.origin, routePath: '/croptest', legacy: true, browser, repetition };
    const candidateFlow = { origin: candidateServer.origin, routePath: '/crop-test', legacy: false, browser, repetition };
    const pair = repetition % 2 === 1
      ? [await measureFlow(baselineFlow), await measureFlow(candidateFlow)]
      : [await measureFlow(candidateFlow), await measureFlow(baselineFlow)];
    if (repetition % 2 === 1) {
      baselineRuns.push(pair[0]);
      candidateRuns.push(pair[1]);
    } else {
      candidateRuns.push(pair[0]);
      baselineRuns.push(pair[1]);
    }
  }
} finally {
  await browser.close();
  await Promise.all([
    new Promise((resolve) => baselineServer.server.close(resolve)),
    new Promise((resolve) => candidateServer.server.close(resolve)),
  ]);
}

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmVersion = spawnSync(npmCommand, ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' }).stdout.trim();
const report = {
  measuredAt: new Date().toISOString(),
  repository: 'https://github.com/minjuko/farm-copilot',
  measurement: '2024 team-end to 2026 candidate CRA production bundles; common crop selection flow; Playwright Chromium',
  baselineSha,
  candidateSha,
  tooling: {
    node: process.version,
    npm: npmVersion,
    chromium: browser.version(),
    playwright: require('@playwright/test/package.json').version,
    command: 'npm ci && npm run build (each source tree); node frontend/e2e/measure-2024-crop-options.mjs <2024-build> <current-build> <output.json>',
    viewport: '1280x800',
    repetitions: 5,
    context: 'fresh Playwright BrowserContext per run; baseline and candidate order alternated; no storage state or cache reuse',
  },
  fixture,
  server: 'Node static servers with SPA fallback; localhost:8000 API endpoints intercepted; all other origins aborted',
  metric: 'count of GET /prediction/get_crop_names/ requests; excludes auth, capability, region, and all other endpoints',
  calculation: 'per-run request count; median of five runs; discrete middle observation; range is min/max',
  baseline: { codeSha: baselineSha, routePath: '/croptest', runs: baselineRuns, summary: summarize(baselineRuns) },
  candidate: { codeSha: candidateSha, routePath: '/crop-test', runs: candidateRuns, summary: summarize(candidateRuns) },
  limitations: [
    'The 2024 and 2026 apps use different route paths and authentication implementations; both were set to an authenticated fixture state.',
    'This is a common interaction comparison, not an identical-source or production-service comparison.',
    'Only crop-option request count is measured; response time, model inference, other endpoints, and user-perceived speed are excluded.',
  ],
};
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ baseline: report.baseline.summary, candidate: report.candidate.summary, outputPath }, null, 2));
