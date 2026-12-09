import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        // 大型套件各自分包，首頁不必一次下載地圖、圖表與 Firebase
        manualChunks(id) {
          if (id.endsWith('.css')) return undefined;
          if (id.includes('node_modules/mapbox-gl')) return 'mapbox';
          if (id.includes('node_modules/chart.js')) return 'chartjs';
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) return 'firebase';
          if (id.includes('node_modules/datatables') || id.includes('node_modules/jquery')) return 'datatables';
        },
      },
    },
  },
});
