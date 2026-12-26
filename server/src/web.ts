import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync } from 'fs';
import path from 'path';
import express, { type Request, type Response, type Router } from 'express';
import { config } from './config';

/**
 * Serves the exported web client. Pages carry the current match state inside them, so the
 * first paint shows the real score without waiting for a second request.
 */
interface Page { before: string; after: string; scripts: string[] }

/** Every page is read once, at start. After that a visit touches no files, and no address can reach one that is not in this list. */
function loadPages(root: string): Map<string, Page> {
  const pages = new Map<string, Page>();
  if (!existsSync(root)) return pages;
  for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!name.endsWith('.html')) continue;
    const html = readFileSync(path.join(root, name), 'utf8');
    const end = html.lastIndexOf('</body>');
    // Next writes small inline scripts into each page. The policy allows exactly those, by hash.
    const scripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    pages.set(name.split(path.sep).join('/'), { before: end < 0 ? html : html.slice(0, end), after: end < 0 ? '' : html.slice(end), scripts: [...new Set(scripts)] });
  }
  return pages;
}

/** 'self' covers a socket on the same address in current browsers; older Safari needs it spelled out. */
const ownSocket = config.externalUrl ? [config.externalUrl.replace(/^http/, 'ws')] : ['ws:', 'wss:'];
export const directives = (scripts: string[] = []) => ({
  'default-src': ["'self'"], 'script-src': ["'self'", ...scripts], 'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:'], 'font-src': ["'self'", 'data:', 'blob:'], 'media-src': ["'self'", 'data:', 'blob:'],
  'connect-src': ["'self'", ...ownSocket], 'worker-src': ["'self'", 'blob:'], 'object-src': ["'none'"], 'base-uri': ["'self'"],
  'form-action': ["'self'"], 'frame-ancestors': ["'none'"],
});
const policy = (scripts: string[]) => Object.entries(directives(scripts)).map(([name, from]) => `${name} ${from.join(' ')}`).join('; ');

export function webRoutes(stateJson: () => string | null): Router {
  const r = express.Router();
  const root = config.webDir;
  const pages = loadPages(root);

  const sendPage = (res: Response, file: string, status: number): boolean => {
    const page = pages.get(file);
    if (!page) return false;
    const state = stateJson();
    const embedded = state ? `<script id="kb-state" type="application/json">${state.replace(/</g, '\\u003c')}</script>` : '';
    res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': policy(page.scripts) });
    res.send(page.before + embedded + page.after);
    return true;
  };

  // Pages have one address each, without the .html, and always go through sendPage.
  // Extra slashes in front go too: "//other.site/x.html" would otherwise send the visitor to other.site.
  r.get(/\.html$/, (req, res) => { res.redirect(301, `/${req.path.replace(/^[/\\]+/, '').replace(/(index)?\.html$/, '')}`); });

  // The Docker build leaves .br and .gz copies next to large files, so this small server never compresses them itself.
  r.get(/\.(js|css|svg|json|txt|glb|wasm)$/, (req: Request, res, next) => {
    const file = path.join(root, path.normalize(decode(req.path)));
    if (!file.startsWith(root + path.sep)) return next();
    const accepts = String(req.headers['accept-encoding'] ?? '');
    for (const [ext, encoding] of [['.br', 'br'], ['.gz', 'gzip']] as const) {
      if (!new RegExp(`\\b${encoding}\\b`).test(accepts) || !existsSync(file + ext)) continue;
      res.type(path.extname(file)).set({ 'Content-Encoding': encoding, Vary: 'Accept-Encoding', 'Cache-Control': cacheFor(file) });
      return res.sendFile(file + ext, { cacheControl: false, headers: { 'Content-Type': res.get('Content-Type')! } });
    }
    next();
  });

  r.use(express.static(root, { index: false, redirect: false, cacheControl: false, setHeaders: (res, file) => res.setHeader('Cache-Control', cacheFor(file)), extensions: [] }));

  r.get('/{*page}', (req: Request, res, next) => {
    const name = path.posix.normalize(decode(req.path)).replace(/^\/+|\/+$/g, '');
    if (name.includes('..') || name.includes('\0')) return next();
    if (/\.\w{2,5}$/.test(name)) return next(); // a missing file, not a page
    if (sendPage(res, name ? `${name}.html` : 'index.html', 200) || (name && sendPage(res, `${name}/index.html`, 200))) return;
    if (sendPage(res, '404.html', 404)) return;
    next();
  });
  return r;
}

const decode = (p: string) => { try { return decodeURIComponent(p); } catch { return '/'; } };
const cacheFor = (file: string) => (/[\\/]_next[\\/]static[\\/]/.test(file) ? 'public, max-age=31536000, immutable'
  : /\.(html|txt|webmanifest)$|sw\.js$|manifest\.json$/.test(file) ? 'no-cache' : 'public, max-age=86400');
