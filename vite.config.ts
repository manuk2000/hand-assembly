import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // HTTPS + LAN access: browsers only allow the camera on https:// or localhost,
  // so another laptop on the network needs https://<this-mac-ip>:5173.
  plugins: [basicSsl()],
  server: { host: true },
  build: { copyPublicDir: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
