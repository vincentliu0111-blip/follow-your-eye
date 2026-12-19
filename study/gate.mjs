// The preview is returned only in response to an authenticated POST. Never cache it.
const origin = 'https://vincentliu.ai';
export async function authorize(request, env, page, equal = (a,b) => crypto.subtle.timingSafeEqual(a,b)) {
  const headers = new Headers({
    'Cache-Control':'private, no-store',
    'Content-Type':'text/plain; charset=utf-8',
    'X-Content-Type-Options':'nosniff',
    'X-Robots-Tag':'noindex, noarchive',
    'Vary':'Origin'
  });
  const response = (status, body = null) => new Response(body, {status, headers});
  const url = new URL(request.url);
  if (url.pathname !== '/unlock' || url.search) return response(404);
  if (request.headers.get('Origin') !== origin) return response(403);
  headers.set('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'POST');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    return response(204);
  }
  if (request.method !== 'POST') return response(405);
  const secret = env.STUDY_CODE;
  if (typeof secret !== 'string' || !env.ATTEMPTS) return response(503);
  const custom = secret.startsWith('v2:');
  if (custom ? secret.length <= 3 : !/^[A-Z0-9-]{16,32}$/.test(secret)) return response(503);
  const ip = request.headers.get('CF-Connecting-IP') || 'anonymous';
  if (!(await env.ATTEMPTS.limit({key:ip})).success) {
    headers.set('Retry-After', '60');
    return response(429);
  }
  if (request.headers.get('Content-Type') !== 'application/json') return response(415);
  const length = Number(request.headers.get('Content-Length'));
  if (!(length > 0 && length <= 24576)) return response(413);
  let code;
  try { code = (await request.json())?.code; } catch { return response(400); }
  if (typeof code !== 'string' || !code.trim() || /[\r\n]/.test(code)) return response(403);
  const bytes = new TextEncoder();
  // Encoded storage preserves whitespace through CLI input. Legacy codes retain
  // their original case-insensitive behavior only until the owner changes them.
  const input = bytes.encode(code.normalize('NFC'));
  if (input.length > 3747) return response(403);
  const candidate = custom ? 'v2:' + btoa(String.fromCharCode(...input)) : code.trim().toUpperCase();
  const supplied = bytes.encode(candidate), expected = bytes.encode(secret);
  if (supplied.length !== expected.length || !equal(supplied, expected)) return response(403);
  return response(200, page);
}
