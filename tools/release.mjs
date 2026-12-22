// Записывает release.json: версию, список файлов приложения и их SHA-256.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

// На Windows пути с обратной чертой: по таким адресам телефон файлов не найдёт
export const webPath = (dir, name, base) => `${dir}/${name}`.slice(base.length).replace(/[\\/]+/g, '/');

export async function buildRelease() {
  const paths = ['index.html', 'manifest.webmanifest'];
  for (const dir of ['css', 'icons', 'js']) {
    const entries = await readdir(new URL(`${dir}/`, root), { recursive: true, withFileTypes: true });
    for (const e of entries) {
      if (e.isFile()) paths.push(webPath(e.parentPath, e.name, fileURLToPath(root)));
    }
  }
  const sha = (data) => createHash('sha256').update(data).digest('hex');
  const files = {};
  for (const path of paths.sort()) files[path] = sha(await readFile(new URL(path, root)));
  const { VERSION } = await import(new URL('js/version.js', root));
  return { version: VERSION, id: `${VERSION}-${sha(JSON.stringify(files)).slice(0, 12)}`, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const release = await buildRelease();
  await writeFile(new URL('release.json', root), `${JSON.stringify(release, null, 2)}\n`);
  console.log(`release.json: ${release.id}, файлов: ${Object.keys(release.files).length}`);
}
