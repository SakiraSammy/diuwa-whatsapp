// CommonJS version of debugController.js for binary compatibility

const enableVisibleMode = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const session = req.app.sessionManager.getSession(sessionId);

        if (!session) {
            return res.status(404).json({
                success: false,
                error: 'Session not found'
            });
        }

        // Close current headless session
        await session.close();

        // Create new visible session
        const { WhatsAppSession } = require('../services/WhatsAppSession-cjs.cjs');
        const visibleSession = new WhatsAppSession(sessionId);

        // Temporarily enable visible mode
        visibleSession.visibleMode = true;

        const initialized = await visibleSession.initialize();

        if (initialized) {
            // Replace session in manager
            req.app.sessionManager.sessions.set(sessionId, visibleSession);

            res.json({
                success: true,
                message: 'Session restarted in visible mode. Check the browser window for QR code.',
                session: await visibleSession.getStatus()
            });
        } else {
            res.status(500).json({
                success: false,
                error: 'Failed to restart session in visible mode'
            });
        }
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

const getSessionScreenshot = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const session = req.app.sessionManager.getSession(sessionId);

        if (!session || !session.page) {
            return res.status(404).json({
                success: false,
                error: 'Session not found or not initialized'
            });
        }

        const screenshot = await session.page.screenshot({
            encoding: 'base64',
            type: 'png',
            fullPage: false,
            clip: { x: 0, y: 0, width: 800, height: 600 }
        });

        res.json({
            success: true,
            screenshot: `data:image/png;base64,${screenshot}`,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

module.exports = {
    enableVisibleMode,
    getSessionScreenshot
};