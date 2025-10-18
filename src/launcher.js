// CommonJS launcher for binary compatibility
const path = require('path');

console.log('🚀 Starting WhatsApp Bulk API...');

// Check if we're running inside pkg binary
const isPackaged = typeof process.pkg !== 'undefined';

// For both binary and source, try to use ES module version
(async () => {
    try {
        // Set up ES module environment
        if (isPackaged) {
            // In binary, we need to polyfill import.meta.url
            global.__filename = __filename;
            global.__dirname = __dirname;
        }

        // Try to import the ES module version
        await import('./server.js');
    } catch (error) {
        console.error('❌ Failed to start ES module server:', error.message);

        if (isPackaged) {
            // Fallback to complete CommonJS version for binary
            console.log('🔄 Falling back to complete CommonJS version for binary...');
            try {
                require('./server-cjs.cjs');
            } catch (fallbackError) {
                console.error('❌ CommonJS fallback also failed:', fallbackError.message);
                process.exit(1);
            }
        } else {
            process.exit(1);
        }
    }
})();