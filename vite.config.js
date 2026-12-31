import react from '@vitejs/plugin-react';
export default ({ mode }) => ({
  plugins: [react()],
  base: mode === 'pages' ? '/nightly/' : '/',
  build: { chunkSizeWarningLimit: 2000, outDir: mode === 'pages' ? 'dist-pages/nightly' : 'dist' },
});
