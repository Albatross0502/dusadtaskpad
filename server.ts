import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.get('/api/auth/config', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: true,
      provider: 'firebase_google',
      superAdminDomain: 'gmail.com',
    });
  });
  app.get('/api/storage/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      driveConfigured: false,
      supabaseConfigured: false,
      activeProvider: 'local_preview',
      folderPattern: 'DUSAD TASKPAD/<Department>/<Task ID>',
      maxFileSizeBytes: 25 * 1024 * 1024,
      missingDriveConfig: [],
    });
  });
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, message: 'API route not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // HMR is disabled behind the preview proxy; keep Vite's real client helpers
    // (updateStyle, removeStyle, createHotContext, ErrorOverlay) without opening
    // a WebSocket that gets closed without opening and triggers an unhandled rejection.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace('transport.connect(createHMRHandler(handleMessage));', '/* HMR disabled */')
          .replace('setupForwardConsoleHandler(transport, forwardConsole);', '/* console forward disabled */');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`DUSAD TASKPAD server listening at http://${HOST}:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start DUSAD TASKPAD server:', err);
  process.exit(1);
});
