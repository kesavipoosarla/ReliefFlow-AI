import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { runAiForecastWithGrounding } from './src/server/aiPredictHandler.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/ai/predict', async (req, res) => {
    try {
      const result = await runAiForecastWithGrounding(req.body ?? {});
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
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Relief Flow server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Relief Flow server:', err);
  process.exit(1);
});
