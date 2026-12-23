#!/usr/bin/env node
/**
 * 基于本地 git tracked 文件，通过 GitHub API 同步到已有公开仓库（增量 blob + 单次 commit）。
 * 用法：$env:GITHUB_TOKEN = "<token>"; node scripts/sync-to-github-api.js
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');

const token = process.env.GITHUB_TOKEN;
if (!token) { console.error('缺少环境变量 GITHUB_TOKEN'); process.exit(1); }
const root = path.resolve(__dirname, '..');
const ownerIdx = process.argv.indexOf('--owner');
const repoIdx = process.argv.indexOf('--repo');
const owner = ownerIdx >= 0 ? process.argv[ownerIdx + 1] : 'Holly-hee';
const repo = repoIdx >= 0 ? process.argv[repoIdx + 1] : 'campus-canteen-review-repo1';
const rp = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

function api(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
    const req = https.request({
      hostname: 'api.github.com', path: urlPath, method,
      headers: {
        'User-Agent': 'campus-canteen-review-sync',
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
      },
    }, (res) => {
      let raw = '';
      res.on('data', (c) => raw += c);
      res.on('end', () => {
        let parsed = {};
        try { parsed = raw ? JSON.parse(raw) : {}; } catch (_) { parsed = { raw }; }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`${method} ${urlPath} -> HTTP ${res.statusCode}: ${parsed.message || raw}`));
        } else resolve(parsed);
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('API 请求超时')));
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  const files = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files'], { cwd: root, encoding: 'utf8' })
    .split(/\r?\n/).filter(Boolean);
  const ref = await api('GET', `${rp}/git/ref/heads/main`);
  const commit = await api('GET', `${rp}/git/commits/${ref.object.sha}`);

  const tree = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const blob = await api('POST', `${rp}/git/blobs`, {
      content: fs.readFileSync(path.join(root, f)).toString('base64'),
      encoding: 'base64',
    });
    tree.push({ path: f, mode: '100644', type: 'blob', sha: blob.sha });
    if ((i + 1) % 20 === 0 || i + 1 === files.length) console.log(`  blobs ${i + 1}/${files.length}`);
  }

  const treeObj = await api('POST', `${rp}/git/trees`, { tree });
  const newCommit = await api('POST', `${rp}/git/commits`, {
    message: `sync: 同步本地仓库 (${files.length} files)`,
    tree: treeObj.sha,
    parents: [commit.sha],
  });
  await api('PATCH', `${rp}/git/refs/heads/main`, { sha: newCommit.sha });
  console.log(`已同步 ${files.length} 个文件到 ${owner}/${repo}，commit ${newCommit.sha.slice(0, 7)}`);
})().catch((e) => { console.error('同步失败：', e.message); process.exit(1); });
