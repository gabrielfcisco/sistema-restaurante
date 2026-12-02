import { readFile, writeFile, mkdir, copyFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
const root = resolve(import.meta.dirname, '..');
process.chdir(root);
const sdk = resolve(process.env.ANDROID_HOME ?? '.tools/android-sdk');
const java = process.env.JAVA_HOME;
if (!java) throw new Error('Defina JAVA_HOME para um JDK compatível com Gradle/Capacitor.');
const env = { ...process.env, ANDROID_HOME: sdk, GRADLE_USER_HOME: resolve('.tools/gradle') };
const run = (file, args, cwd = root) => {
  const r = spawnSync(file, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('Falha na compilação Android. Consulte a saída anterior.');
};
// Chave local persistente, nunca substituída nem embutida no APK. Pode ser fornecida pelo ambiente.
if (!env.RESTAURANTE_KEYSTORE) {
  const dir = resolve('.tools/assinatura'); await mkdir(dir, { recursive: true });
  const file = join(dir, 'android.json');
  let key;
  let created = false;
  try { key = JSON.parse(await readFile(file, 'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    key = { password: randomBytes(32).toString('hex'), alias: 'restaurante', path: join(dir, 'restaurante.jks') };
    await writeFile(file, JSON.stringify(key), { flag: 'wx', mode: 0o600 });
    created = true;
  }
  Object.assign(env, { RESTAURANTE_KEYSTORE: key.path, RESTAURANTE_STORE_PASSWORD: key.password, RESTAURANTE_KEY_PASSWORD: key.password, RESTAURANTE_KEY_ALIAS: key.alias });
  try { await access(key.path); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    if (!created) throw new Error('Chave de assinatura ausente. Restaure a chave original antes de gerar atualizações.');
    run(join(java, 'bin/keytool.exe'), ['-genkeypair', '-keystore', key.path, '-storepass:env', 'RESTAURANTE_STORE_PASSWORD', '-keypass:env', 'RESTAURANTE_KEY_PASSWORD', '-alias', key.alias, '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Restaurante Grupo 9', '-storetype', 'JKS']);
  }
}
for (const name of ['mesa', 'garcom']) {
  const dir = resolve('apps', name);
  run(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build'], dir);
  run(process.execPath, [resolve('node_modules/@capacitor/cli/bin/capacitor'), 'sync', 'android'], dir);
  await writeFile(join(dir, 'android/local.properties'), 'sdk.dir=' + sdk.replaceAll('\\', '/') + '\n');
  const wrapper = join(dir, 'android/gradle/wrapper/gradle-wrapper.jar');
  run(join(java, 'bin/java.exe'), ['-classpath', wrapper, 'org.gradle.wrapper.GradleWrapperMain', '--no-daemon', 'assembleRelease'], join(dir, 'android'));
  await mkdir('release/android', { recursive: true });
  const output = resolve('release/android/Restaurante-' + name + '-0.2.0.apk');
  await copyFile(join(dir, 'android/app/build/outputs/apk/release/app-release.apk'), output);
  run(join(java, 'bin/java.exe'), ['-jar', join(sdk, 'build-tools/37.0.0/lib/apksigner.jar'), 'verify', '--verbose', output]);
}
console.log('APKs release gerados e assinaturas verificadas. Preserve a chave local para futuras atualizações.');
