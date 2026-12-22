import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Libraries the first page needs change far less often than the app: in files of their own they stay in the browser's
// cache when the site is updated. Everything else is split by page (see src/lib/lazyPage.jsx).
const pack = (id) => {
  if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
  if (/node_modules\/(@radix-ui|@floating-ui|@dnd-kit|sonner|react-remove-scroll|react-remove-scroll-bar|react-style-singleton|use-callback-ref|use-sidecar|aria-hidden|get-nonce)\//.test(id)) return 'ui';
  return undefined;
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { rollupOptions: { output: { manualChunks: pack } } },
});
