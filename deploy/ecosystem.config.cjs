// pm2 프로세스 설정: 서버가 죽거나 재부팅돼도 API를 다시 띄운다
module.exports = {
  apps: [{
    name: 'rental-api',
    cwd: __dirname + '/../server',
    script: 'src/index.js',
    node_args: '--env-file=.env',
    max_memory_restart: '300M',
  }],
}
