import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, '..');
const require = createRequire(path.join(frontend, 'package.json'));
const { chromium } = require('@playwright/test');
const [baselineBuild, candidateBuild, outputPath, baselineSha, candidateSha] = process.argv.slice(2);
if (![baselineBuild, candidateBuild, outputPath, baselineSha, candidateSha].every(Boolean)) {
  throw new Error('Usage: node measure-production-crop-options.mjs <baseline-build> <candidate-build> <output.json> <baseline-sha> <candidate-sha>');
}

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

async function measureOne(buildPath, buildPathLabel, codeSha, browser) {
  const { server, origin } = await startStaticServer(buildPath);
  const runs = [];
  try {
    for (let repetition = 1; repetition <= 5; repetition += 1) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      let cropRequests = 0;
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

      await page.goto(`${origin}/crop-test`, { waitUntil: 'networkidle' });
      await page.getByPlaceholder('재배 면적 (평)').fill('100');
      await page.getByPlaceholder('지역 선택').click();
      await page.getByText(fixture.regions[0], { exact: true }).click();
      const cropSelect = page.getByRole('combobox');

      const addCrop = async (crop, ratio) => {
        await cropSelect.fill(crop);
        await page.getByRole('option', { name: crop }).click();
        await page.getByPlaceholder('ex) 0.5, 1').fill(ratio);
        await page.getByRole('button', { name: /추가하기/ }).click();
      };
      const initialRequests = cropRequests;
      await addCrop('감자', '0.5');
      await page.getByText('1. 작물: 감자').waitFor();
      const afterFirstAdd = cropRequests;
      await page.getByText('1. 작물: 감자').locator('..').locator('..').locator('svg').click();
      await addCrop('고구마', '0.5');
      await page.getByText('1. 작물: 고구마').waitFor();
      runs.push({
        repetition,
        freshBrowserContext: true,
        initialLookupRequests: initialRequests,
        firstAdditionDelta: afterFirstAdd - initialRequests,
        secondAdditionAfterRemovalDelta: cropRequests - afterFirstAdd,
        totalCropOptionRequests: cropRequests,
      });
      await context.close();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  const totals = runs.map((run) => run.totalCropOptionRequests);
  const sorted = [...totals].sort((a, b) => a - b);
  return {
    codeSha,
    buildPathLabel,
    runs,
    summary: {
      initialLookupMedian: median(runs.map((run) => run.initialLookupRequests)),
      firstAdditionDeltaMedian: median(runs.map((run) => run.firstAdditionDelta)),
      secondAdditionAfterRemovalDeltaMedian: median(runs.map((run) => run.secondAdditionAfterRemovalDelta)),
      totalMedian: median(totals),
      totalRange: [sorted[0], sorted.at(-1)],
    },
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const browser = await chromium.launch({ headless: true });
try {
  const baseline = await measureOne(baselineBuild, 'baseline/frontend/build', baselineSha, browser);
  const candidate = await measureOne(candidateBuild, 'candidate/frontend/build', candidateSha, browser);
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npmVersion = spawnSync(npmCommand, ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' }).stdout.trim();
  const report = {
    measuredAt: new Date().toISOString(),
    repository: 'https://github.com/minjuko/farm-copilot',
    measurement: 'CRA production static bundle, direct SPA deep link, Playwright Chromium',
    baselineSha,
    candidateSha,
    tooling: {
      node: process.version,
      npm: npmVersion,
      chromium: browser.version(),
      playwright: require('@playwright/test/package.json').version,
      command: 'npm run build (REACT_APP_API_BASE_URL=http://localhost:8000); node frontend/e2e/measure-production-crop-options.mjs <baseline-build> <candidate-build> <output.json> <baseline-sha> <candidate-sha>',
      viewport: '1280x800',
      repetitions: 5,
      context: 'new Playwright BrowserContext each repetition; no storage state or cache reuse',
    },
    fixture,
    server: 'Node static server with index.html SPA fallback; only localhost:8000 API fixtures intercepted; all other origins aborted',
    metric: 'count of GET /prediction/get_crop_names/ requests; excludes auth, capability, region, and all other endpoints',
    calculation: 'per-run request count; median of five runs; discrete middle observation; range is min/max',
    baseline,
    candidate,
  };
  await (await import('node:fs/promises')).writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ baseline: baseline.summary, candidate: candidate.summary, outputPath }, null, 2));
} finally {
  await browser.close();
}
