import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vitest/config';

// Browsers allow the camera only on https:// or localhost. Plain `npm run dev` serves http://localhost
// (no certificate warning); `npm run dev:lan` adds HTTPS and listens on the network for other laptops.
declare const process: { env: Record<string, string | undefined> };
const lan = process.env.LAN === '1';

export default defineConfig({
  base: './',
  plugins: lan ? [basicSsl()] : [],
  server: { host: lan },
  build: { copyPublicDir: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
