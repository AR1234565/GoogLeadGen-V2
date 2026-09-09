module.exports = {
  apps: [
    {
      name: 'lead-generation',
      script: './run_batch.sh',
      cwd: '/home/techversol/Desktop/GoogLeadGen_V1_20251207/GoogLeadGen_V1_20251207',
      interpreter: 'bash',
      autorestart: true,
      // Don't loop forever once all keywords are done (clean exit)
      stop_exit_codes: [0],
      max_restarts: 50,
      min_uptime: '30s',
      kill_timeout: 30000,
      env: {
        DISPLAY: process.env.DISPLAY || ':0',
      },
    },
  ],
};
