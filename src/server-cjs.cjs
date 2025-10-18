// Complete CommonJS version of server.js for binary compatibility
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const dotenv = require('dotenv');
const path = require('path');

// Handle both binary and source environments
const __packagedDir = typeof process.pkg !== 'undefined'
    ? path.dirname(process.execPath)
    : __dirname;

// Load environment variables
dotenv.config();

// Import CommonJS modules
const { SessionManager } = require('./services/SessionManager-cjs.cjs');
const { MessageQueue } = require('./services/MessageQueue-cjs.cjs');
const { SessionUtils } = require('./utils/sessionUtils-cjs.cjs');
const { createSession, getSession, getAllSessions, closeSession } = require('./controllers/sessionController-cjs.cjs');
const { sendMessage, sendBulkMessages } = require('./controllers/messageController-cjs.cjs');
const { enableVisibleMode, getSessionScreenshot } = require('./controllers/debugController-cjs.cjs');
const database = require('./database-mock.cjs');

async function startServer() {
    console.log('🚀 Starting WhatsApp Bulk API (CommonJS)...');

    const app = express();
    const PORT = process.env.PORT || 4000;
    const HOST = process.env.HOST || '127.0.0.1';

    app.use(cors());
    app.use(express.json());

    // Serve static files
    const publicPath = typeof process.pkg !== 'undefined'
        ? path.join(__packagedDir, 'public')  // Binary: public is in same dir as executable
        : path.join(__packagedDir, '../public'); // Source: public is in parent dir
    app.use(express.static(publicPath));

    // Different rate limits for different endpoints
    const apiLimiter = rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: 200, // Increased for API calls
        standardHeaders: true,
        legacyHeaders: false,
    });

    const strictLimiter = rateLimit({
        windowMs: 5 * 60 * 1000, // 5 minutes
        max: 10, // Strict limit for session creation
        standardHeaders: true,
        legacyHeaders: false,
    });

    // Apply general rate limiting to all requests
    app.use('/api', apiLimiter);
    app.use('/api/sessions', (req, res, next) => {
        if (req.method === 'POST') {
            strictLimiter(req, res, next);
        } else {
            next();
        }
    });

    const sessionManager = new SessionManager(parseInt(process.env.MAX_SESSIONS) || 5);
    const messageQueue = new MessageQueue(sessionManager);

    app.sessionManager = sessionManager;
    app.messageQueue = messageQueue;

    // Restore persisted sessions on startup
    sessionManager.restorePersistedSessions().then(() => {
        console.log('🚀 Session restoration completed');
    }).catch(error => {
        console.error('Session restoration failed:', error);
    });

    // Session routes
    app.post('/api/sessions', createSession);
    app.get('/api/sessions', getAllSessions);
    app.get('/api/sessions/:sessionId', getSession);
    app.delete('/api/sessions/:sessionId', closeSession);

    // Message routes
    app.post('/api/messages/send', sendMessage);
    app.post('/api/messages/bulk', sendBulkMessages);

    // Test message endpoint
    app.post('/api/messages/test', async (req, res) => {
        try {
            const { sessionId, phoneNumber, message } = req.body;

            if (!sessionId || !phoneNumber || !message) {
                return res.status(400).json({
                    success: false,
                    error: 'sessionId, phoneNumber, and message are required'
                });
            }

            const session = req.app.sessionManager.getSession(sessionId);
            if (!session) {
                return res.status(404).json({
                    success: false,
                    error: 'Session not found'
                });
            }

            if (!session.isConnected) {
                return res.status(400).json({
                    success: false,
                    error: 'Session not connected'
                });
            }

            const result = await session.sendMessage(phoneNumber, message);

            // Save message to database
            try {
                const status = result.success ? 'sent' : 'failed';
                const errorMessage = result.success ? null : result.error;
                await database.saveMessage(sessionId, phoneNumber, message, status, errorMessage);
            } catch (dbError) {
                console.error('Failed to save message to database:', dbError);
            }

            res.json({
                success: result.success,
                message: result.success ? 'Test message sent successfully' : 'Failed to send test message',
                result
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    // Debug routes
    app.post('/api/sessions/:sessionId/visible', enableVisibleMode);
    app.get('/api/sessions/:sessionId/screenshot', getSessionScreenshot);

    // Message history endpoints
    app.get('/api/messages/history/:sessionId', async (req, res) => {
        try {
            const { sessionId } = req.params;
            const limit = parseInt(req.query.limit) || 50;
            const offset = parseInt(req.query.offset) || 0;

            const history = await database.getMessageHistory(sessionId, limit, offset);
            const count = await database.getMessageCount(sessionId);

            res.json({
                success: true,
                sessionId,
                history,
                totalCount: count,
                limit,
                offset
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    // Get all message history (across all sessions)
    app.get('/api/messages/history', async (req, res) => {
        try {
            const limit = parseInt(req.query.limit) || 50;
            const offset = parseInt(req.query.offset) || 0;

            const history = await database.getMessageHistory(null, limit, offset);
            const count = await database.getMessageCount();

            res.json({
                success: true,
                history,
                totalCount: count,
                limit,
                offset
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    // Get messages by phone number
    app.get('/api/messages/phone/:phoneNumber', async (req, res) => {
        try {
            const { phoneNumber } = req.params;
            const limit = parseInt(req.query.limit) || 50;
            const offset = parseInt(req.query.offset) || 0;

            const messages = await database.getMessagesByPhoneNumber(phoneNumber, limit, offset);

            res.json({
                success: true,
                phoneNumber,
                messages,
                limit,
                offset
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    // Database statistics
    app.get('/api/messages/stats', async (req, res) => {
        try {
            const stats = await database.getStats();

            res.json({
                success: true,
                stats
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    // Queue stats
    app.get('/api/queue/stats', async (req, res) => {
        try {
            const stats = await messageQueue.getStats();
            res.json({
                success: true,
                stats
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    });

    // Health check
    app.get('/api/health', (req, res) => {
        res.json({
            success: true,
            message: 'WhatsApp Bulk API is running (CommonJS)',
            timestamp: new Date().toISOString(),
            mode: 'binary'
        });
    });

    // Basic routes
    app.get('/', (req, res) => {
        const indexPath = typeof process.pkg !== 'undefined'
            ? path.join(__packagedDir, 'public/index.html')  // Binary: public is in same dir as executable
            : path.join(__packagedDir, '../public/index.html'); // Source: public is in parent dir
        res.sendFile(indexPath);
    });

    // Graceful shutdown
    process.on('SIGINT', async () => {
        console.log('Shutting down gracefully...');
        await sessionManager.closeAllSessions();
        await database.close();
        process.exit(0);
    });

    // Schedule database cleanup (remove old messages every day)
    setInterval(async () => {
        try {
            await database.deleteOldMessages(30); // Keep messages for 30 days
        } catch (error) {
            console.error('Database cleanup failed:', error);
        }
    }, 24 * 60 * 60 * 1000); // Run every 24 hours

    // Start server
    app.listen(PORT, HOST, () => {
        console.log(`Server running on ${HOST}:${PORT}`);
        console.log(`API endpoints:`);
        console.log(`- POST /api/sessions - Create new WhatsApp session`);
        console.log(`- GET /api/sessions - Get all sessions`);
        console.log(`- GET /api/sessions/:sessionId - Get specific session`);
        console.log(`- DELETE /api/sessions/:sessionId - Close session`);
        console.log(`- POST /api/messages/send - Send single message`);
        console.log(`- POST /api/messages/bulk - Send bulk messages`);
        console.log(`- POST /api/messages/test - Send test message`);
        console.log(`- GET /api/messages/history - Get message history`);
        console.log(`- GET /api/messages/stats - Get database statistics`);
        console.log(`- GET /api/queue/stats - Get queue statistics`);
        console.log(`- GET /api/health - Health check`);
        console.log(`Dashboard: http://${HOST}:${PORT}`);
    });
}

// Start the server
startServer().catch(error => {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
});