import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const extension = join(import.meta.dirname, '..', 'vscode-chat-html');
const require = createRequire(join(extension, 'package.json'));
const { build } = require('esbuild');
const target = join(import.meta.dirname, '..', 'target', 'chatfolio-cli');
await mkdir(target, { recursive: true });
await build({ entryPoints: [join(import.meta.dirname, 'chatfolio.ts')],
    outfile: join(target, 'chatfolio.cjs'), platform: 'node', format: 'cjs',
    target: 'node22', bundle: true, legalComments: 'eof' });
if (process.platform === 'win32') {
    await writeFile(join(target, 'chatfolio.cmd'), '@echo off\r\nnode "%~dp0chatfolio.cjs" %*\r\n');
}
await copyFile(join(import.meta.dirname, '..', 'LICENSE'), join(target, 'LICENSE'));
await copyFile(join(import.meta.dirname, 'README.md'), join(target, 'README.md'));
const notices = [];
for (const name of ['highlight.js', 'markdown-it', 'argparse', 'entities', 'linkify-it', 'mdurl', 'punycode.js', 'uc.micro']) {
    for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
        try { notices.push(`# ${name}\n\n${await readFile(join(extension, 'node_modules', name, file), 'utf8')}`); break; }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
}
await writeFile(join(target, 'ThirdPartyNotices.txt'), notices.join('\n\n'));