'use strict';

const { start } = require('./app');

start().catch(error => {
    console.error('[Server] No se pudo iniciar:', error.message);
    process.exit(1);
});
