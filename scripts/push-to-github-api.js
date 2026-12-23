#!/usr/bin/env node
/**
 * 通过 GitHub REST API（api.github.com）创建公开仓库并一次性推送本地仓库全部文件。
 * 适用于 github.com:443 不可达但 api.github.com 可达的网络环境。
 *
 * 用法：
 *   $env:GITHUB_TOKEN = "<Personal Access Token，勾选 repo 权限>"
 *   node scripts/push-to-github-api.js [--repo campus-canteen-review-repo1]
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error('缺少环境变量 GITHUB_TOKEN');
  process.exit(1);
}

const args = process.argv.slice(2);
const repoIdx = args.indexOf('--repo');
const requestedRepo = repoIdx >= 0 ? args[repoIdx + 1] : 'campus-canteen-review-repo1';
const root = path.resolve(__dirname, '..');
const IGNORE = new Set(['.git', 'node_modules', 'project.private.config.json']);

function api(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
    const req = https.request({
      hostname: 'api.github.com',
      path: urlPath,
      method,
      headers: {
        'User-Agent': 'campus-canteen-review-publisher',
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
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
        } else {
          resolve(parsed);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('API 请求超时')));
    if (data) req.write(data);
    req.end();
  });
}

function collectFiles(dir, rel = '') {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (IGNORE.has(name)) continue;
    const abs = path.join(dir, name);
    const r = rel ? `${rel}/${name}` : name;
    if (fs.statSync(abs).isDirectory()) out.push(...collectFiles(abs, r));
    else out.push({ path: r, abs });
  }
  return out;
}

async function createPublicRepo(name) {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error(`仓库名「${name}」含 GitHub 不支持的字符，请使用 --repo 指定英文名称`);
  }
  const repoObj = await api('POST', '/user/repos', {
    name,
    private: false,
    auto_init: true,
    description: '校园食堂菜品评价小程序（1组 · 阶段②设计与实现）',
  });
  if (repoObj.name !== name) {
    await api('DELETE', `/repos/${encodeURIComponent(repoObj.owner.login)}/${encodeURIComponent(repoObj.name)}`).catch(() => {});
    throw new Error(`GitHub 将仓库名「${name}」改写为「${repoObj.name}」，已删除该仓库，请换用英文名`);
  }
  return repoObj;
}

(async () => {
  const user = await api('GET', '/user');
  const owner = user.login;
  console.log(`GitHub 用户：${owner}`);

  const repoObj = await createPublicRepo(requestedRepo);
  const repo = repoObj.name;
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const branch = repoObj.default_branch || 'main';
  console.log(`已创建公开仓库：${owner}/${repo}（private=${repoObj.private}，默认分支=${branch}）`);

  const baseRef = await api('GET', `${repoPath}/git/ref/heads/${encodeURIComponent(branch)}`);
  const baseCommit = await api('GET', `${repoPath}/git/commits/${baseRef.object.sha}`);

  const files = collectFiles(root);
  console.log(`准备上传 ${files.length} 个文件…`);

  const tree = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const content = fs.readFileSync(f.abs).toString('base64');
    const blob = await api('POST', `${repoPath}/git/blobs`, { content, encoding: 'base64' });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    if ((i + 1) % 20 === 0 || i + 1 === files.length) {
      console.log(`  blobs ${i + 1}/${files.length}`);
    }
  }

  const treeObj = await api('POST', `${repoPath}/git/trees`, { base_tree: baseCommit.tree.sha, tree });
  const commit = await api('POST', `${repoPath}/git/commits`, {
    message: 'feat: 校园食堂菜品评价小程序阶段2设计与实现',
    tree: treeObj.sha,
    parents: [baseCommit.sha],
  });
  await api('PATCH', `${repoPath}/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha });

  gitRemote(owner, repo, token);
  console.log(`完成：${repoObj.html_url}（公开：${!repoObj.private}）`);
})().catch((e) => {
  console.error('推送失败：', e.message);
  process.exit(1);
});

function gitRemote(owner, repo, tok) {
  const { execFileSync } = require('child_process');
  try { execFileSync('git', ['remote', 'remove', 'origin'], { cwd: root, stdio: 'ignore' }); } catch (_) {}
  execFileSync('git', ['remote', 'add', 'origin', `https://github.com/${owner}/${repo}.git`], { cwd: root });
}
