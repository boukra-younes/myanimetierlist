import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Libraries the first page needs change far less often than the app: in files of their own they stay in the browser's
// cache when the site is updated. Everything else is split by page (see src/lib/lazyPage.jsx).
const LIBRARIES = [
  { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 2 },
  { name: 'ui', test: /node_modules[\\/](@radix-ui|@floating-ui|@dnd-kit|sonner|react-remove-scroll|react-remove-scroll-bar|react-style-singleton|use-callback-ref|use-sidecar|aria-hidden|get-nonce)[\\/]/, priority: 1 },
];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The browsers the site has always been built for: Vite's own default would leave older phones without a page.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    // esbuild writes the styles for those browsers with plain min-width queries and no copied rules, unlike the
    // minifier Vite uses by default.
    cssMinify: 'esbuild',
    rolldownOptions: { output: { codeSplitting: { groups: LIBRARIES } } },
  },
});
