import { GET, POST } from '../../api/dispatch.js';

/** Netlify's door to the same Dispatcher that Vercel runs from api/dispatch.ts. */
export default async function handler(request: Request, context?: { ip?: string }): Promise<Response> {
  if (request.method === 'GET') return GET();
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
  // Rate limits key on x-forwarded-for, which a caller can fake here. Netlify's own IP can't be.
  const headers = new Headers(request.headers);
  headers.set('x-forwarded-for', context?.ip ?? 'unknown');
  return POST(new Request(request.url, { method: 'POST', headers, body: await request.text() }));
}
