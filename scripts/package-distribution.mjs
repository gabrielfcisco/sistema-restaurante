import { readFile, writeFile, mkdir, cp, copyFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = resolve(import.meta.dirname, '..');
process.chdir(root);
const mode = process.argv[2] ?? 'all';
const run = (exe, args, cwd = root) => {
  const r = spawnSync(exe, args, { cwd, stdio: 'inherit', windowsHide: true, env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' } });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('Falha em ' + exe);
};
const builder = resolve('node_modules/electron-builder/cli.js');
const electronVersion = JSON.parse(await readFile('node_modules/electron/package.json', 'utf8')).version;
if (mode === 'apps' || mode === 'all') {
  for (const name of ['recepcao', 'caixa', 'administracao', 'cozinha', 'bar']) {
    run(process.execPath, [builder, '--win', '--x64', '--dir', '-c.win.signAndEditExecutable=false', '-c.electronVersion=' + electronVersion], resolve('apps', name));
  }
}
if (mode === 'server' || mode === 'all') {
  const stage = resolve('release/servidor');
  await mkdir(join(stage, 'api'), { recursive: true });
  await copyFile(process.execPath, join(stage, 'node.exe'));
  await cp('apps/api/dist', join(stage, 'api'), { recursive: true });
  await cp('apps/api/prisma', join(stage, 'prisma'), { recursive: true, filter: source => !source.endsWith('seed.ts') });
  await cp('packaging/server', stage, { recursive: true });
  for (const name of ['instalar.ps1', 'painel.ps1']) {
    const content = await readFile(join(stage, name), 'utf8');
    await writeFile(join(stage, name), '\uFEFF' + content.replace(/^\uFEFF/, ''));
  }
  await cp('assets/cardapio', join(stage, 'assets/cardapio'), { recursive: true, filter: source => !source.replaceAll('\\', '/').includes('/uploads') });
  const pkg = JSON.parse(await readFile('apps/api/package.json', 'utf8'));
  const dependencies = { ...pkg.dependencies, prisma: pkg.devDependencies.prisma };
  delete dependencies['@restaurante/contracts'];
  for (const name of Object.keys(dependencies)) dependencies[name] = JSON.parse(await readFile(join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
  await writeFile(join(stage, 'package.json'), JSON.stringify({ name: 'restaurante-servidor', version: '0.2.1', private: true, type: 'module', dependencies }, null, 2));
  run(process.execPath, [resolve(process.execPath, '../node_modules/npm/bin/npm-cli.js'), 'install', '--omit=dev', '--ignore-scripts'], stage);
  const mysql = process.env.RESTAURANTE_MYSQL_BIN;
  if (!mysql) throw new Error('Informe RESTAURANTE_MYSQL_BIN apontando à distribuição MySQL Windows (sem diretório de dados).');
  await access(join(mysql, 'bin/mysqld.exe'));
  for (const dir of ['bin', 'lib', 'share', 'docs']) await cp(join(mysql, dir), join(stage, 'mysql', dir), { recursive: true });
  for (const name of ['LICENSE', 'README']) { try { await copyFile(join(mysql, name), join(stage, 'mysql', name)); } catch { /* Alguns pacotes usam docs/License.txt. */ } }
  await copyFile('.tools/RestauranteApi.exe', join(stage, 'RestauranteApi.exe'));
  await copyFile('.tools/vc_redist.x64.exe', join(stage, 'vc_redist.x64.exe'));
  const compiler = join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  run(compiler, ['/nologo', '/target:winexe', '/win32manifest:' + resolve('packaging/server/panel.manifest'), '/out:' + join(stage, 'Restaurante Servidor.exe'), resolve('packaging/server/Panel.cs')]);
  run(process.execPath, [resolve('scripts/test-server-standalone.mjs')]);
}
const iscc = process.env.ISCC ?? resolve('.tools/inno/ISCC.exe');
await mkdir('release/instaladores', { recursive: true });
if (mode === 'apps' || mode === 'all' || mode === 'installers') run(iscc, ['/Qp', '/DSourceRoot=' + root, 'packaging/aplicativos.iss']);
if (mode === 'server' || mode === 'all' || mode === 'installers') run(iscc, ['/Qp', '/DSourceRoot=' + root, 'packaging/servidor.iss']);
