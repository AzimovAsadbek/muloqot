import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import type { Plugin } from 'vite';

const publicDir = new URL('./public/', import.meta.url);
const worker = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8');
const digest = (file: string | Uint8Array) => createHash('sha256').update(file).digest('base64');

export function offlineEncounter(): Plugin {
  return {
    name: 'imkon-offline-encounter',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const entry = bundle['index.html'];
        if (entry?.type !== 'asset') this.error('Missing the built HTML for the offline encounter');
        const assets: Record<string, string> = {};
        for (const item of Object.values(bundle)) {
          if (item.fileName.startsWith('assets/'))
            assets['/' + item.fileName] = digest(item.type === 'chunk' ? item.code : item.source);
        }
        const fonts = 'fonts/manrope/';
        for (const path of [
          'favicon.ico',
          'site.webmanifest',
          'brand/favicon-32.png',
          'brand/apple-touch-icon.png',
          'brand/icon-192.png',
          'brand/icon-512.png',
          'brand/icon-maskable-512.png',
          ...readdirSync(new URL(fonts, publicDir))
            .filter((f) => /\.(css|woff2)$/.test(f))
            .map((f) => fonts + f),
        ])
          assets['/' + path] = digest(readFileSync(new URL(path, publicDir)));
        const hash = createHash('sha256').update(entry.source).digest('hex').slice(0, 20);
        const shell = 'encounter-' + hash + '.html';
        this.emitFile({ type: 'asset', fileName: shell, source: entry.source });
        assets['/' + shell] = digest(entry.source);
        const version = createHash('sha256')
          .update(worker)
          .update(JSON.stringify(assets))
          .digest('hex')
          .slice(0, 24);
        const manifest = { cacheName: 'imkon-encounter-' + version, shell: '/' + shell, assets };
        this.emitFile({
          type: 'asset',
          fileName: 'encounter-worker.js',
          source: worker.replace('/* build manifest */ null', () => JSON.stringify(manifest)),
        });
      },
    },
  };
}
