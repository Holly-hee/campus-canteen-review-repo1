const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const cfDir = path.join(root, 'cloudfunctions');
const shared = path.join(cfDir, '_shared');
const names = fs.readdirSync(cfDir).filter((n) => fs.statSync(path.join(cfDir, n)).isDirectory() && n !== '_shared');

for (const name of names) {
  const dir = path.join(cfDir, name);
  const commonDir = path.join(dir, 'common');
  fs.mkdirSync(commonDir, { recursive: true });
  fs.copyFileSync(path.join(shared, 'index.js'), path.join(commonDir, 'index.js'));
  const pkg = {
    name,
    version: '1.0.0',
    main: 'index.js',
    dependencies: { 'wx-server-sdk': '~2.6.0' },
  };
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
}
console.log('Prepared cloud functions:', names.join(', '));
