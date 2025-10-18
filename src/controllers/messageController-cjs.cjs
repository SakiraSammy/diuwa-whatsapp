// CommonJS version of messageController.js for binary compatibility

const sendMessage = async (req, res) => {
    try {
        const { phoneNumber, message, sessionId } = req.body;

        if (!phoneNumber || !message) {
            return res.status(400).json({
                success: false,
                error: 'Phone number and message are required'
            });
        }

        let session;
        if (sessionId) {
            session = req.app.sessionManager.getSession(sessionId);
            if (!session || !session.isConnected) {
                return res.status(400).json({
                    success: false,
                    error: 'Specified session not found or not connected'
                });
            }
        } else {
            session = req.app.sessionManager.getAvailableSession();
            if (!session) {
                return res.status(400).json({
                    success: false,
                    error: 'No connected sessions available'
                });
            }
        }

        const result = await session.sendMessage(phoneNumber, message);

        res.json({
            success: result.success,
            sessionId: result.sessionId,
            message: result.success ? 'Message sent successfully' : result.error
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

const sendBulkMessages = async (req, res) => {
    try {
        const { messages } = req.body;

        if (!Array.isArray(messages) || messages.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Messages array is required and cannot be empty'
            });
        }

        for (const msg of messages) {
            if (!msg.phoneNumber || !msg.message) {
                return res.status(400).json({
                    success: false,
                    error: 'Each message must have phoneNumber and message fields'
                });
            }
        }

        await req.app.messageQueue.addBulk(
            messages.map(msg => ({
                data: msg,
                opts: { delay: Math.random() * 60000 }
            }))
        );

        res.json({
            success: true,
            message: `${messages.length} messages queued for processing`,
            count: messages.length
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

module.exports = {
    sendMessage,
    sendBulkMessages
};