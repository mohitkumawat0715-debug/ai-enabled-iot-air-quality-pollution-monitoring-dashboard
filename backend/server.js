// NPM-Only Entrypoint (No Docker Required)
// Boots the compiled TypeScript backend from dist/index.js
const { bootstrap } = require('./dist/index');
void bootstrap();
