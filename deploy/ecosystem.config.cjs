// PM2 — menjalankan build standalone Next.js di VPS.
// Dikirim bersama setiap rilis oleh .github/workflows/deploy-vps.yml.
// Env runtime dibaca dari /home/deploy/app/shared/.env (tidak ada di repo).
module.exports = {
  apps: [
    {
      name: "nooh",
      cwd: "/home/deploy/app/current",
      script: "server.js",
      node_args: "--env-file=/home/deploy/app/shared/.env --max-old-space-size=384",
      env: {
        NODE_ENV: "production",
        PORT: "3000",
        HOSTNAME: "127.0.0.1",
      },
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "450M",
      time: true,
    },
  ],
};
