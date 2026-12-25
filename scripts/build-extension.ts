import { buildSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

// 🧩 Builds the VS Code extension into dist/vs-stagent.vsix (Phase 34). A .vsix is a zip with two small lists in it.

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = path.join(repoDir, 'vscode-extension');
const manifest = JSON.parse(fs.readFileSync(path.join(home, 'package.json'), 'utf8'));

const bundle = (file: string, options: object) => Buffer.from(buildSync({ entryPoints: [path.join(home, file)], bundle: true, write: false, target: 'es2022', charset: 'utf8', ...options }).outputFiles[0].contents);
const asIs = (file: string) => fs.readFileSync(path.join(home, file));
const xml = (text: string) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

const files: Record<string, Buffer> = {
  '[Content_Types].xml': Buffer.from(
    `<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${Object.entries({ json: 'application/json', vsixmanifest: 'text/xml', cjs: 'application/javascript', js: 'application/javascript', css: 'text/css', svg: 'image/svg+xml' })
      .map(([ending, type]) => `<Default Extension=".${ending}" ContentType="${type}"/>`)
      .join('')}</Types>`,
  ),
  'extension.vsixmanifest': Buffer.from(
    `<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="${manifest.name}" Version="${manifest.version}" Publisher="${manifest.publisher}"/><DisplayName>${xml(manifest.displayName)}</DisplayName><Description>${xml(manifest.description)}</Description></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>`,
  ),
  'extension/package.json': asIs('package.json'),
  'extension/extension.cjs': bundle('extension.ts', { platform: 'node', format: 'cjs', external: ['vscode'] }),
  'extension/queue.js': bundle('queue.ts', { platform: 'browser', format: 'iife' }),
  'extension/queue.css': asIs('queue.css'),
  'extension/icon.svg': asIs('icon.svg'),
};

function zip(entries: Record<string, Buffer>): Buffer {
  const UTF8_NAMES = 0x0800, DEFLATE = 8, DATE_1980 = 0x21;
  const bodies: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name);
    const packed = zlib.deflateRawSync(content);
    const common = Buffer.alloc(26); // the part both headers share
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(UTF8_NAMES, 2);
    common.writeUInt16LE(DEFLATE, 4);
    common.writeUInt16LE(DATE_1980, 8);
    common.writeUInt32LE(zlib.crc32(content), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(content.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    bodies.push(Buffer.from('PK\x03\x04'), common, nameBytes, packed);
    index.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), common, tail, nameBytes);
    at += 30 + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(18);
  const count = Object.keys(entries).length;
  end.writeUInt16LE(count, 4);
  end.writeUInt16LE(count, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...bodies, directory, Buffer.from('PK\x05\x06'), end]);
}

const out = path.join(repoDir, 'dist');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'vs-stagent.vsix'), zip(files));
// the same files unpacked, for the tests
const unpacked = path.join(out, 'vscode-extension');
fs.rmSync(unpacked, { recursive: true, force: true });
fs.mkdirSync(unpacked);
for (const [name, content] of Object.entries(files)) if (name.startsWith('extension/')) fs.writeFileSync(path.join(unpacked, path.basename(name)), content);
console.log(`🧩 dist/vs-stagent.vsix ${manifest.version}`);
