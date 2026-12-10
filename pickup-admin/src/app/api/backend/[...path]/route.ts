import { allowedProxyQuery, allowedProxyRoute } from '@/services/proxyPolicy';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const BACKEND = 'https://pickup-backend-engine-v2.onrender.com';
const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const error = (status: number, code: string) => Response.json({ code }, { status, headers });
async function relay(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join('/');
  if (!allowedProxyRoute(request.method, path)) return error(404, 'NOT_FOUND');
  const expectedOrigin = process.env.ADMIN_ORIGIN ?? 'http://localhost:3000';
  const origin = request.headers.get('origin');
  if ((origin && origin !== expectedOrigin) || request.headers.get('sec-fetch-site') === 'cross-site' ||
      (request.method !== 'GET' && origin !== expectedOrigin)) return error(403, 'ORIGIN_NOT_ALLOWED');
  const authorization = request.headers.get('authorization');
  if (!authorization || !/^Bearer [A-Za-z0-9_.-]{1,10000}$/.test(authorization)) return error(401, 'UNAUTHORIZED');
  const query = new URL(request.url).searchParams;
  if (!allowedProxyQuery(path, query)) return error(400, 'INVALID_QUERY');
  let body: string | undefined;
  if (request.method !== 'GET') {
    if (!request.headers.get('content-type')?.startsWith('application/json')) return error(415, 'JSON_REQUIRED');
    if (Number(request.headers.get('content-length') ?? 0) > 10_000) return error(413, 'BODY_TOO_LARGE');
    // Stream with a strict cap; never buffer arbitrary input or record request bodies.
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 10_000) { await reader.cancel(); return error(413, 'BODY_TOO_LARGE'); }
        chunks.push(value);
      }
    }
    body = Buffer.concat(chunks).toString('utf8');
    try { JSON.parse(body); } catch { return error(400, 'INVALID_JSON'); }
  }
  try {
    const upstream = await fetch(BACKEND + '/v1/' + path + (query.size ? '?' + query.toString() : ''), {
      method: request.method, body, cache: 'no-store', redirect: 'error',
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25_000),
    });
    if (!upstream.headers.get('content-type')?.includes('application/json')) return error(502, 'INVALID_BACKEND_RESPONSE');
    return new Response(await upstream.text(), {
      status: upstream.status, headers: { ...headers, 'Content-Type': 'application/json' },
    });
  } catch { return error(503, 'BACKEND_UNAVAILABLE'); }
}
export const GET = relay;
export const PATCH = relay;
export const POST = relay;
