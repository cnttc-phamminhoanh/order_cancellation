module.exports = {
  apps: [
    {
      name: 'order-cancellation-api',
      script: './index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'production',
        PORT: 4006,
        HOST: '127.0.0.1',
      },
    },
  ],
};
