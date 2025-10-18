import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import fs from 'fs';
import { SessionManager } from './services/SessionManager.js';
import { MessageQueue } from './services/MessageQueue.js';
import { SessionUtils } from './utils/sessionUtils.js';
import { createSession, getSession, getAllSessions, closeSession, regenerateSessionQR } from './controllers/sessionController.js';
import { sendMessage, sendBulkMessages, sendBulkMessageWithCampaign, completeBulkCampaign } from './controllers/messageController.js';
import { enableVisibleMode, getSessionScreenshot } from './controllers/debugController.js';
import { login, register, getProfile, changePassword, getUsers } from './controllers/authController.js';
import { getBulkCampaigns, getBulkCampaignDetails, getBulkStats } from './controllers/bulkController.js';
import { authenticateToken, optionalAuth, requireAdmin } from './middleware/auth.js';
import database from './database.js';

// Handle both binary and source environments
const __filename = typeof process.pkg !== 'undefined'
    ? global.__filename || __filename
    : fileURLToPath(import.meta.url);
const __dirname = typeof process.pkg !== 'undefined'
    ? global.__dirname || path.dirname(__filename)
    : path.dirname(__filename);

dotenv.config();

// Function to detect and validate chromium path at startup
function detectAndValidateChromium() {
    const chromiumLocations = [
        '/snap/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/chromium',
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable'
    ];

    // Check if current CHROMIUM_PATH is valid
    if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
        console.log(`✓ Using configured Chromium at: ${process.env.CHROMIUM_PATH}`);
        return process.env.CHROMIUM_PATH;
    }

    // Try to find chromium in common locations
    for (const location of chromiumLocations) {
        if (fs.existsSync(location)) {
            console.log(`✓ Found Chromium at: ${location}`);
            if (!process.env.CHROMIUM_PATH || process.env.CHROMIUM_PATH !== location) {
                console.log(`⚠️  Updating CHROMIUM_PATH from ${process.env.CHROMIUM_PATH || 'undefined'} to ${location}`);
                process.env.CHROMIUM_PATH = location;
            }
            return location;
        }
    }

    // Try using which command
    try {
        const whichChromium = execSync('which chromium 2>/dev/null || which chromium-browser 2>/dev/null || which google-chrome 2>/dev/null', { encoding: 'utf8' }).trim();
        if (whichChromium) {
            console.log(`✓ Found Chromium via which command: ${whichChromium}`);
            process.env.CHROMIUM_PATH = whichChromium;
            return whichChromium;
        }
    } catch (e) {
        // which command failed
    }

    console.error('❌ Chromium not found! Please install chromium or set CHROMIUM_PATH environment variable.');
    console.error('   Try: sudo apt-get install chromium-browser');
    console.error('   Or set CHROMIUM_PATH in your .env file');

    return null;
}

// Validate chromium at startup
const chromiumPath = detectAndValidateChromium();
if (!chromiumPath) {
    console.error('❌ Cannot start server without Chromium. Exiting...');
    process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve static files
app.use(express.static(path.join(__dirname, '../public')));

// Different rate limits for different endpoints
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200, // Increased for API calls
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: 'Too many requests. Please wait a moment and try again.',
      retryAfter: Math.round(req.rateLimit.resetTime / 1000)
    });
  }
});

const strictLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 10, // Strict limit for session creation
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: 'Too many session requests. Please wait a moment and try again.',
      retryAfter: Math.round(req.rateLimit.resetTime / 1000)
    });
  }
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
app.database = database;

// Restore persisted sessions on startup
sessionManager.restorePersistedSessions().then(() => {
  console.log('🚀 Session restoration completed');
}).catch(error => {
  console.error('Session restoration failed:', error);
});

// Authentication routes (public)
app.post('/api/auth/login', login);
app.post('/api/auth/register', optionalAuth, register); // Allow admin to create users
app.get('/api/auth/profile', authenticateToken, getProfile);
app.post('/api/auth/change-password', authenticateToken, changePassword);
app.get('/api/auth/users', authenticateToken, requireAdmin, getUsers);

// Session routes (protected)
app.post('/api/sessions', authenticateToken, createSession);
app.get('/api/sessions', authenticateToken, getAllSessions);
app.get('/api/sessions/:sessionId', authenticateToken, getSession);
app.delete('/api/sessions/:sessionId', authenticateToken, closeSession);
app.post('/api/sessions/:sessionId/regenerate-qr', authenticateToken, regenerateSessionQR);

// Message routes (protected)
app.post('/api/messages/send', authenticateToken, sendMessage);
app.post('/api/messages/bulk', authenticateToken, sendBulkMessages);
app.post('/api/messages/bulk/send', authenticateToken, sendBulkMessageWithCampaign);
app.post('/api/messages/bulk/complete', authenticateToken, completeBulkCampaign);

// Test message endpoint (protected)
app.post('/api/messages/test', authenticateToken, async (req, res) => {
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
// Debug routes (protected - admin only)
app.post('/api/sessions/:sessionId/visible', authenticateToken, requireAdmin, enableVisibleMode);
app.get('/api/sessions/:sessionId/screenshot', authenticateToken, getSessionScreenshot);

// Bulk campaign endpoints (protected)
app.get('/api/bulk/campaigns', authenticateToken, getBulkCampaigns);
app.get('/api/bulk/campaigns/:campaignId', authenticateToken, getBulkCampaignDetails);
app.get('/api/bulk/stats', authenticateToken, getBulkStats);

// Message history endpoints (protected)
app.get('/api/messages/history/:sessionId', authenticateToken, async (req, res) => {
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
app.get('/api/messages/history', authenticateToken, async (req, res) => {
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
app.get('/api/messages/phone/:phoneNumber', authenticateToken, async (req, res) => {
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
app.get('/api/messages/stats', authenticateToken, async (req, res) => {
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
app.get('/api/queue/stats', authenticateToken, async (req, res) => {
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
    message: 'WhatsApp Bulk API is running',
    timestamp: new Date().toISOString()
  });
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

// Bind to localhost only (security: prevent external direct access)
const HOST = process.env.HOST || '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`Server running on ${HOST}:${PORT}`);
  console.log(`API endpoints:`);
  console.log(`- POST /api/sessions - Create new WhatsApp session`);
  console.log(`- GET /api/sessions - Get all sessions`);
  console.log(`- GET /api/sessions/:sessionId - Get specific session`);
  console.log(`- DELETE /api/sessions/:sessionId - Close session`);
  console.log(`- POST /api/messages/send - Send single message`);
  console.log(`- POST /api/messages/bulk - Send bulk messages`);
  console.log(`- GET /api/queue/stats - Get queue statistics`);
  console.log(`- GET /api/health - Health check`);
});