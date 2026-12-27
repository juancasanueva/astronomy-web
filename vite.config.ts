import { defineConfig } from 'vite';
import { header, PAGES } from './src/site.ts';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'site',
      transformIndexHtml: { order: 'pre', handler: (html, { path }) => html.replace('<!-- site -->', () => header(path.endsWith(PAGES.near) ? 'near' : 'old')) },
    },
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rolldownOptions: { input: Object.values(PAGES) } },
});
