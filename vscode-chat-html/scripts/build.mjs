import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const target = resolve('../target/vscode-chat-html');
const { scripts, dependencies, devDependencies, private: localOnly, ...manifest } = JSON.parse(await readFile('package.json', 'utf8'));
await build({ entryPoints: ['src/extension.ts'], outfile: resolve(target, manifest.main), bundle: true,
    platform: 'node', format: 'cjs', target: 'node22', external: ['vscode'], minify: true, legalComments: 'eof' });
await mkdir(resolve(target, 'media'), { recursive: true });
for (const file of ['package.nls.json', 'package.nls.zh-cn.json', 'media/archive.svg', manifest.icon, 'README.md', 'CHANGELOG.md']) {
    await copyFile(file, resolve(target, file));
}
await copyFile('../LICENSE', resolve(target, 'LICENSE'));
const licenses = [];
for (const pkg of ['highlight.js', 'markdown-it', 'argparse', 'entities', 'linkify-it', 'mdurl', 'punycode.js', 'uc.micro']) {
    for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
        const value = await readFile(`node_modules/${pkg}/${name}`, 'utf8').catch(error => {
            if (error.code !== 'ENOENT') throw error;
            return '';
        });
        if (value) { licenses.push(`# ${pkg}\n\n${value}`); break; }
    }
}
await writeFile(resolve(target, 'ThirdPartyNotices.txt'), licenses.join('\n\n'));
await writeFile(resolve(target, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(resolve(target, '.vscodeignore'), `**\n!README.md\n!CHANGELOG.md\n!LICENSE\n!ThirdPartyNotices.txt\n!package.json\n!package.nls*.json\n!dist/extension.cjs\n!media/archive.svg\n!${manifest.icon}\n`);