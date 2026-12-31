interface Env {
  /** Comma-separated backup/failover Gemini API keys stored as a Worker secret */
  GEMINI_API_KEYS?: string;
  /** Optional single key secret fallback */
  GEMINI_API_KEY?: string;
  /** Comma-separated allowed browser origins */
  ALLOWED_ORIGINS?: string;
  /** Default Gemini model if caller omits one */
  DEFAULT_MODEL?: string;
}

const MAX_BODY_BYTES = 32 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 12;

// Isolate-level sliding window limiter (for global limits, also add a Cloudflare WAF Rate Limit rule)
const ipHits = new Map<string, number[]>();
let rrCursor = 0;

function parseKeys(env: Env): string[] {
  const combined = env.GEMINI_API_KEYS || env.GEMINI_API_KEY || '';
  return combined
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function getAllowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

function isOriginAllowed(origin: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true;
  for (const pattern of allowed) {
    if (pattern === origin) return true;
    // Support exact subdomain wildcards like "https://*.pages.dev"
    if (pattern.includes('*.')) {
      const [scheme, rest] = pattern.split('://');
      const suffix = rest?.replace(/^\*\./, '');
      if (scheme && suffix && origin.startsWith(`${scheme}://`)) {
        const host = origin.slice(scheme.length + 3);
        if (host.endsWith(`.${suffix}`) && !host.includes('/')) {
          return true;
        }
      }
    }
  }
  return false;
}

function corsHeaders(origin: string | null, allowed: string[]): HeadersInit {
  const allowOrigin = origin && isOriginAllowed(origin, allowed) ? origin : allowed[0] || '';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = ipHits.get(ip) || [];
  const recent = prev.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQ) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  // Light cleanup to keep memory bounded
  if (ipHits.size > 2000) {
    for (const [k, v] of ipHits) {
      if (v.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return false;
}

function jsonResp(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = getAllowedOrigins(env);
    const cors = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname !== '/api/direct') {
      return jsonResp({ error: 'Not found' }, 404, cors);
    }

    if (request.method !== 'POST') {
      return jsonResp({ error: 'Method not allowed' }, 405, cors);
    }

    if (allowed.length > 0 && origin && !isOriginAllowed(origin, allowed)) {
      return jsonResp({ error: 'Origin not allowed' }, 403, cors);
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (isRateLimited(clientIp)) {
      return jsonResp({ error: 'Rate limit exceeded. Try again shortly.' }, 429, cors);
    }

    const keys = parseKeys(env);
    if (keys.length === 0) {
      return jsonResp({ error: 'Server Gemini keys are not configured.' }, 500, cors);
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return jsonResp({ error: 'Request payload too large.' }, 413, cors);
    }

    let payload: {
      model?: string;
      systemInstruction?: unknown;
      contents?: unknown;
      generationConfig?: unknown;
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonResp({ error: 'Invalid JSON body.' }, 400, cors);
    }

    if (!payload.contents) {
      return jsonResp({ error: 'Missing contents field.' }, 400, cors);
    }

    const model = (payload.model || env.DEFAULT_MODEL || 'gemini-3.5-flash-lite').trim();
    const forwardBody = JSON.stringify({
      systemInstruction: payload.systemInstruction,
      contents: payload.contents,
      generationConfig: payload.generationConfig,
    });

    // Round-robin starting index with automatic failover on 429 / 503
    const startIdx = rrCursor % keys.length;
    rrCursor = (rrCursor + 1) % keys.length;

    let lastStatus = 502;
    let lastError = 'Upstream Gemini request failed.';

    for (let attempt = 0; attempt < keys.length; attempt++) {
      const apiKey = keys[(startIdx + attempt) % keys.length];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: forwardBody,
        });

        if (res.ok) {
          const text = await res.text();
          return new Response(text, {
            status: 200,
            headers: { 'Content-Type': 'application/json', ...cors },
          });
        }

        lastStatus = res.status;
        // Fail over cleanly to the next key on rate-limit or temporary overload
        if (res.status === 429 || res.status === 503 || res.status === 500) {
          lastError = `Upstream HTTP ${res.status} (failover exhausted)`;
          continue;
        }

        // Non-retryable error (e.g. 400 bad request / 403 invalid key)
        const errBody = await res.text().catch(() => '');
        return jsonResp(
          { error: `Gemini HTTP ${res.status}: ${errBody.slice(0, 140) || res.statusText}` },
          res.status,
          cors
        );
      } catch (err) {
        lastStatus = 502;
        lastError = err instanceof Error ? err.message : 'Network error calling Gemini.';
      }
    }

    return jsonResp({ error: lastError }, lastStatus, cors);
  },
};
