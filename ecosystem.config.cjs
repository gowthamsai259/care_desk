const path = require('node:path');

const projectRoot = __dirname;

module.exports = {
  apps: [
    {
      name: 'care-desk-backend',
      script: path.join(projectRoot, 'scripts/run-backend-dev.sh'),
      cwd: projectRoot,
      interpreter: 'bash',
      autorestart: true,
      watch: false,
      time: true,
      env: {
        PORT: '8059',
      },
    },
    {
      name: 'care-desk-frontend',
      script: 'npm',
      args: 'run dev',
      cwd: path.join(projectRoot, 'frontend'),
      autorestart: true,
      watch: false,
      time: true,
    },
  ],
};
