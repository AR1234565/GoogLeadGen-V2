module.exports = {
  apps: [{
    name: 'lead-generation',
    script: './batch_runner.js',
    cwd: __dirname,
    args: '100',
    interpreter: process.execPath,
    autorestart: true,
    stop_exit_codes: [0],
    max_restarts: 5,
    min_uptime: '30s',
    kill_timeout: 60000,
    env: { DISPLAY: process.env.DISPLAY || ':0' },
  }],
};
