import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages（/mogumogu_scheduler/ 配下）でも動くよう相対パスで出力
export default defineConfig({
  base: './',
  plugins: [react()],
});
