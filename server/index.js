import { createApp } from './app.js';

const { app, config } = createApp();

app.listen(config.port, () => {
  console.log(`GEMA-SIAGA server aktif di http://localhost:${config.port} (mode=${config.dataMode})`);
});
