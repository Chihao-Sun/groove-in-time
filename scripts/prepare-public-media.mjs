import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const assets = JSON.parse(await readFile(new URL('./published-media.json', import.meta.url), 'utf8'));
const site = 'https://groove-in-time.superspringsun.chatgpt.site/';
for (const [name, expected] of Object.entries(assets)) {
  const destination = new URL('../public/' + name, import.meta.url);
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const existing = await readFile(destination).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (existing && digest(existing) === expected) continue;
  if (existing) throw new Error('Existing file has a different checksum: ' + name);
  const response = await fetch(new URL(name, site));
  if (!response.ok) throw new Error(name + ' returned HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (digest(bytes) !== expected) throw new Error('Published file has a different checksum: ' + name);
  await writeFile(destination, bytes, { flag: 'wx' });
  console.log(name);
}
