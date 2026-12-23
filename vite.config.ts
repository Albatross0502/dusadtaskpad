import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                debugName: 'dusad-chunks',
                name(moduleId) {
                  const id = moduleId.replaceAll('\\', '/');
                  if (id.includes('/node_modules/')) {
                    if (id.includes('/lucide-react/')) {
                      return 'vendor-icons';
                    }
                    return 'vendor-react';
                  }
                  if (id.includes('/src/components/f1/') || id.includes('/src/constants/foundation')) {
                    return 'module-foundation';
                  }
                  if (
                    id.includes('/src/components/reports/') ||
                    id.includes('/src/components/performance/') ||
                    id.includes('/src/utils/reports') ||
                    id.includes('/src/utils/performance')
                  ) {
                    return 'module-analytics';
                  }
                  if (
                    id.includes('/src/components/admin/') ||
                    id.includes('/src/components/system/') ||
                    id.includes('/src/components/activity/') ||
                    id.includes('/src/utils/admin') ||
                    id.includes('/src/utils/system')
                  ) {
                    return 'module-admin-system';
                  }
                  if (
                    id.includes('/src/components/organisation/') ||
                    id.includes('/src/components/documents/') ||
                    id.includes('/src/components/communication/') ||
                    id.includes('/src/utils/organisation') ||
                    id.includes('/src/utils/documents') ||
                    id.includes('/src/utils/communication')
                  ) {
                    return 'module-org-docs-comm';
                  }
                  return null;
                },
              },
            ],
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env['DISABLE_HMR'] !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env['DISABLE_HMR'] === 'true' ? null : {},
    },
  };
});
