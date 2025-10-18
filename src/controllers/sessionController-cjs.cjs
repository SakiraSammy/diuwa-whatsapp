// CommonJS version of sessionController.js for binary compatibility
const { SessionUtils } = require('../utils/sessionUtils-cjs.cjs');

const createSession = async (req, res) => {
    try {
        const { sessionId } = req.body;

        // Pass the raw sessionId - sanitization will happen in WhatsAppSession constructor
        const session = await req.app.sessionManager.createSession(sessionId);

        const status = await session.getStatus();
        res.json({
            success: true,
            session: status,
            message: 'Session created successfully',
            security: {
                sessionId: session.sessionId,
                userAgent: session.userAgent,
                isolated: true
            }
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
};

const getSession = async (req, res) => {
    try {
        const { sessionId } = req.params;

        // Validate session ID format if needed
        if (!SessionUtils.validateSessionId(sessionId)) {
            console.log(`Invalid session ID format: ${sessionId}`);
            return res.status(400).json({
                success: false,
                error: 'Invalid session ID format'
            });
        }

        const session = req.app.sessionManager.getSession(sessionId);

        if (!session) {
            console.log(`Session not found: ${sessionId}`);
            console.log(`Available sessions: ${Array.from(req.app.sessionManager.sessions.keys()).join(', ')}`);
            return res.status(404).json({
                success: false,
                error: 'Session not found'
            });
        }

        const status = await session.getStatus();
        res.json({
            success: true,
            session: status
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

const getAllSessions = async (req, res) => {
    try {
        const sessions = await req.app.sessionManager.getAllSessions();
        res.json({
            success: true,
            sessions,
            count: sessions.length
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

const closeSession = async (req, res) => {
    try {
        const { sessionId } = req.params;

        // Check if this is a DELETE request (user wants to remove session completely)
        const isDeleteRequest = req.method === 'DELETE';

        if (isDeleteRequest) {
            // Use deleteSession for complete cleanup
            const deleted = await req.app.sessionManager.deleteSession(sessionId);

            if (!deleted) {
                return res.status(404).json({
                    success: false,
                    error: 'Session not found'
                });
            }

            res.json({
                success: true,
                message: 'Session deleted and cleaned up successfully'
            });
        } else {
            // Regular close for POST/PUT requests
            const closed = await req.app.sessionManager.closeSession(sessionId);

            if (!closed) {
                return res.status(404).json({
                    success: false,
                    error: 'Session not found'
                });
            }

            res.json({
                success: true,
                message: 'Session closed successfully'
            });
        }
    } catch (error) {
        console.error('Session close/delete error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

module.exports = {
    createSession,
    getSession,
    getAllSessions,
    closeSession
};