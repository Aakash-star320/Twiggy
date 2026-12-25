import { defineConfig } from 'vite';
export default defineConfig({server:{host:'0.0.0.0',proxy:{'/api':'http://localhost:3001'},watch:{usePolling:true,interval:600,ignored:['**/.qa/**','**/design-kit/**','**/dist/**']}},build:{chunkSizeWarningLimit:1100}});
