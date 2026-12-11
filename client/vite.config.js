import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 개발 중에는 /api 요청을 로컬 Express(3000)로 전달한다.
// 배포 환경에서는 Nginx가 같은 역할을 하므로 프런트 코드는 항상 상대 경로 /api 를 호출한다.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
})
