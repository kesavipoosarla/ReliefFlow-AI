import type { IncomingMessage, ServerResponse } from 'node:http';
import { runAiForecastWithGrounding } from '../../src/server/aiPredictHandler.ts';

interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelLikeResponse extends ServerResponse {
  status: (code: number) => VercelLikeResponse;
  json: (data: unknown) => void;
}

async function readBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = await readBody(req);
    const result = await runAiForecastWithGrounding(body);
    res.status(200).json(result);
  } catch (err) {
    let message =
      err instanceof Error ? err.message : 'AI forecasting request failed.';
    let status = /GEMINI_API_KEY/i.test(message) ? 503 : 400;
    try {
      const parsed = JSON.parse(message) as {
        error?: { code?: number; message?: string };
      };
      if (parsed?.error?.message) {
        message = parsed.error.message;
      }
      if (parsed?.error?.code === 429) {
        status = 429;
      }
    } catch {
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(message)) {
        status = 429;
      }
    }
    res.status(status).json({ error: message });
  }
}
