import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';

/** Runs api/dispatch.ts inside `npm run dev` and `npm run preview`, so no Vercel login is needed locally. */
function localDispatch(): Plugin {
  const handle: Connect.NextHandleFunction = async (req, res) => {
    const api = await import('./api/dispatch.js');
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && !k.startsWith(':')) headers.set(k, v);
    const out = req.method === 'POST'
      ? await api.POST(new Request('http://local/api/dispatch', { method: 'POST', headers, body: Buffer.concat(chunks).toString() }))
      : api.GET();
    res.statusCode = out.status;
    out.headers.forEach((v, k) => res.setHeader(k, v));
    res.end(await out.text());
  };
  return {
    name: 'local-dispatch',
    configureServer: (s) => void s.middlewares.use('/api/dispatch', handle),
    configurePreviewServer: (s) => void s.middlewares.use('/api/dispatch', handle),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'GEMINI_');
  for (const [k, v] of Object.entries(env)) process.env[k] ??= v;
  // Relative paths, so the same build works at a domain root and under /lastlight/ on GitHub Pages.
  return { base: './', plugins: [localDispatch()], build: { target: 'es2022' } };
});
