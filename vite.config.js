import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 로컬에서 `vercel dev`로 API를 함께 띄웠을 때 /api 요청을 넘겨주고 싶다면
    // 아래 proxy를 참고해서 포트를 맞춰 사용하세요 (기본은 비활성).
    // proxy: {
    //   '/api': 'http://localhost:3000',
    // },
  },
});
