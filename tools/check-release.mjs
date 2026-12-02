/** 发布前自检：npm 包该有的、DSH 插件该声明的，缺一个就红。 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const problems = [];
const warn = [];

const need = (cond, msg) => { if (!cond) problems.push(msg); };

need(pkg.name && /^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]*$/.test(pkg.name), 'name 不合法');
need(pkg.private !== true, 'private 还是 true，npm 会拒绝发布');
need(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(String(pkg.version)), 'version 不是 semver');
need(typeof pkg.description === 'string' && pkg.description.length >= 20, 'description 太短（市场卡片就靠这一行）');
need(pkg.license, '缺 license');
need(pkg.engines?.dsh, '缺 engines.dsh（市场靠它判断兼容）');
need(pkg.main, '缺 main');
need(pkg.exports?.['.'], '缺 exports["."]');
need(pkg.dsh?.bundle?.patch, '缺 dsh.bundle.patch');
need(pkg.dsh?.client?.platform === 'web', '缺 dsh.client.platform = "web"');
need(Array.isArray(pkg.files) && pkg.files.includes('lib'), 'files 没包含 lib');
need(Array.isArray(pkg.files) && pkg.files.includes('cordis.patch.yml'), 'files 没包含 cordis.patch.yml（装的时候会找不到补丁，必然失败）');
need(pkg.repository?.url, '缺 repository（列表里要靠它回源核对）');
need(pkg.homepage || pkg.repository?.url, '缺 homepage');
need(pkg.scripts?.prepublishOnly, '缺 prepublishOnly 自检脚本');
if (!pkg.keywords?.includes('dsh')) warn.push('keywords 里建议有 "dsh"');
if (!pkg.keywords?.includes('dsh-plugin')) warn.push('keywords 里建议有 "dsh-plugin"');
if (!pkg.peerDependencies?.['dsh-fish-soul']) warn.push('建议把 dsh-fish-soul 声明成可选 peer（读者要知道它依赖谁）');

if (problems.length) {
  console.error('发布前检查没通过：');
  for (const p of problems) console.error('  ✗ ' + p);
  for (const w of warn) console.error('  ! ' + w);
  process.exit(1);
}
for (const w of warn) console.warn('  ! ' + w);
console.log('发布前检查通过：' + pkg.name + '@' + pkg.version);
