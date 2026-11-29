import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 构建目标：一个完全自包含的 HTML 文件（three.js、样式、脚本全部内联），
// 可直接双击用浏览器打开，不需要 Node、npm、CDN 或本地服务器。
export default defineConfig({
  base: './',
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: 'es2020',
    assetsInlineLimit: 100 * 1024 * 1024,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    outDir: 'dist',
  },
  server: {
    host: '127.0.0.1',
    port: 5188,
  },
});
