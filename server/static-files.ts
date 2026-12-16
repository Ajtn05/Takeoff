import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.bin']);
const MIN_COMPRESS_BYTES = 1024;
const MAX_CACHE_ENTRIES = 96;

type Encoding = 'br' | 'gzip' | 'identity';

interface CachedFile {
  etag: string;
  raw: Promise<Buffer>;
  compressed: Partial<Record<Exclude<Encoding, 'identity'>, Promise<Buffer>>>;
}

const fileCache = new Map<string, CachedFile>();

function preferredEncoding(
  header: string | undefined,
  compressible: boolean,
  length: number,
): Encoding | null {
  if (!header) return 'identity';
  const qualities = new Map<string, number>();
  for (const item of header.toLowerCase().split(',')) {
    const [encoding, parameter = 'q=1'] = item.trim().split(/\s*;\s*/);
    const quality = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(parameter);
    if (quality) qualities.set(encoding, Number(quality[1]));
  }
  const wildcard = qualities.get('*');
  const identity = qualities.get('identity');
  const identityAllowed = identity === undefined ? wildcard !== 0 : identity > 0;
  if (compressible && (length >= MIN_COMPRESS_BYTES || !identityAllowed)) {
    const br = qualities.get('br') ?? wildcard ?? 0;
    const gz = qualities.get('gzip') ?? wildcard ?? 0;
    const minimum = identity ?? 0;
    if (br >= gz && br >= minimum && br > 0) return 'br';
    if (gz >= minimum && gz > 0) return 'gzip';
  }
  return identityAllowed ? 'identity' : null;
}

async function loadCached(file: string): Promise<CachedFile> {
  const info = await stat(file, { bigint: true });
  if (!info.isFile()) throw new Error('Expected a static file');
  const etag = `W/"${info.ino}-${info.size}-${info.mtimeNs}-${info.ctimeNs}"`;
  const existing = fileCache.get(file);
  if (existing?.etag === etag) return existing;
  const entry: CachedFile = {
    etag,
    raw: readFile(file),
    compressed: {},
  };
  if (fileCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = fileCache.keys().next().value;
    if (oldest !== undefined) fileCache.delete(oldest);
  }
  fileCache.set(file, entry);
  try {
    await entry.raw;
  } catch (error) {
    if (fileCache.get(file) === entry) fileCache.delete(file);
    throw error;
  }
  return entry;
}

function compressedBody(entry: CachedFile, encoding: Exclude<Encoding, 'identity'>, raw: Buffer) {
  return (entry.compressed[encoding] ??= (
    encoding === 'br'
      ? brotliAsync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      : gzipAsync(raw, { level: 6 })
  ).catch((error: unknown) => {
    delete entry.compressed[encoding];
    throw error;
  }));
}

export async function serveStaticFiles(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  root: string,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  try {
    const decoded = decodeURIComponent(pathname);
    const normalized = decoded.length > 1 && decoded.endsWith('/') ? decoded.slice(0, -1) : decoded;
    const file = ['/', '/menu', '/controller', '/practice', '/game'].includes(normalized)
      ? resolve(root, 'index.html')
      : resolve(root, `.${decoded}`);
    if (!file.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    const ext = extname(file);
    const entry = await loadCached(file);
    const raw = await entry.raw;
    const encoding = preferredEncoding(
      req.headers['accept-encoding'],
      COMPRESSIBLE.has(ext),
      raw.length,
    );
    res.setHeader('Vary', 'Accept-Encoding');
    if (!encoding) {
      res.writeHead(406).end();
      return;
    }
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    res.setHeader(
      'Cache-Control',
      file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    );
    res.setHeader('ETag', entry.etag);
    const ifNoneMatch = req.headers['if-none-match'];
    if (
      ifNoneMatch === '*' ||
      ifNoneMatch?.split(',').some((tag) => tag.trim().replace(/^W\//, '') === entry.etag.slice(2))
    ) {
      res.writeHead(304).end();
      return;
    }

    const body = encoding === 'identity' ? raw : await compressedBody(entry, encoding, raw);
    if (encoding !== 'identity') res.setHeader('Content-Encoding', encoding);
    res.setHeader('Content-Length', body.length);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end('Not found. Run npm run build before npm start.');
  }
}
