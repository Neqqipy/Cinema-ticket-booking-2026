import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const INITIAL_GZIP_BUDGET_KB = 250;
const FORBIDDEN_INITIAL_CHUNKS = ['recharts', 'opsshell', 'admindashboard', 'jsqr', 'admincinemas'];

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function extractInitialAssetPaths(html) {
  const assets = new Set();
  const assetRegex = /(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g;
  for (const match of html.matchAll(assetRegex)) {
    assets.add(match[1]);
  }
  return [...assets];
}

const indexHtml = readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
const initialAssets = extractInitialAssetPaths(indexHtml);

let totalRawBytes = 0;
let totalGzipBytes = 0;

console.log('=== Initial Bundle Budget Check (dist/index.html) ===');
for (const assetUrl of initialAssets) {
  const filePath = path.join(DIST_DIR, assetUrl.replace(/^\//, ''));
  const content = readFileSync(filePath);
  const gzipped = gzipSync(content, { level: 9 });
  totalRawBytes += content.length;
  totalGzipBytes += gzipped.length;

  const lowerName = path.basename(filePath).toLowerCase();
  for (const forbidden of FORBIDDEN_INITIAL_CHUNKS) {
    if (lowerName.includes(forbidden)) {
      console.error(`FAIL: Chunk không được phép nạp ở trang đầu: ${assetUrl}`);
      process.exit(1);
    }
  }

  console.log(`- ${assetUrl}: raw ${formatKb(content.length)} | gzip ${formatKb(gzipped.length)}`);
}

const totalGzipKb = totalGzipBytes / 1024;
console.log(
  `TOTAL initial (JS + CSS): raw ${formatKb(totalRawBytes)} | gzip ${totalGzipKb.toFixed(2)} KB (budget <= ${INITIAL_GZIP_BUDGET_KB} KB)`,
);

if (totalGzipKb > INITIAL_GZIP_BUDGET_KB) {
  console.error(`FAIL: Initial bundle gzip (${totalGzipKb.toFixed(2)} KB) vượt ngưỡng ${INITIAL_GZIP_BUDGET_KB} KB.`);
  process.exit(1);
}

console.log('PASS: Initial bundle gzip đạt chuẩn <= 250 KB và đã tách riêng Admin/Ops/Recharts.');
