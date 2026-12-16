import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Относительные пути: приложение работает из любой папки на GitHub Pages.
  base: './',
  plugins: [preact()],
  // Библиотека PDF и её шрифт — большие, но грузятся отдельно от приложения (в фоне, после открытия).
  build: { chunkSizeWarningLimit: 1500 },
  test: { environment: 'node' },
});
