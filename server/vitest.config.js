import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // 같은 에뮬레이터를 쓰므로 파일을 순서대로 실행한다
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
