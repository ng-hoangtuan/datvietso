// run-all-tests.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const os = require('os');

function getLocalIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const localIp = getLocalIp();

async function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const req = http.get(`http://${host}:${port}/api/config`, (res) => {
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function main() {
  console.log(`Kiểm tra backend trên ${localIp}:5000...`);
  let isRunning = await isPortOpen(localIp, 5000);
  let serverProcess = null;

  if (!isRunning) {
    console.log(`Backend chưa chạy, đang khởi động backend/server.js...`);
    serverProcess = spawn('node', ['backend/server.js'], {
      cwd: path.resolve(__dirname, '..'),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PORT: '5000' }
    });

    serverProcess.stdout.on('data', (d) => process.stdout.write(`[Backend] ${d}`));
    serverProcess.stderr.on('data', (d) => process.stderr.write(`[Backend ERR] ${d}`));

    // Đợi backend sẵn sàng
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 600));
      isRunning = await isPortOpen(localIp, 5000);
      if (isRunning) break;
    }
  }

  if (!isRunning) {
    console.error(`❌ Không thể kết nối tới backend trên ${localIp}:5000 sau 12 giây!`);
    if (serverProcess) serverProcess.kill();
    process.exit(1);
  }

  console.log(`✅ Backend đã sẵn sàng trên http://${localIp}:5000. Bắt đầu test suite...`);

  const testProcess = spawn('node', ['backend/test-ip-suite.js'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
    env: { ...process.env, TEST_HOST: localIp, TEST_PORT: '5000' }
  });

  testProcess.on('exit', (code) => {
    console.log(`\nKiểm thử hoàn tất với mã thoát: ${code}`);
    if (serverProcess) {
      console.log('Dừng tiến trình backend tạm thời...');
      serverProcess.kill();
    }
    process.exit(code);
  });
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
