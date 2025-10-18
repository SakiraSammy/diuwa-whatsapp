export const sendMessage = async (req, res) => {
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

export const sendBulkMessages = async (req, res) => {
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

export const sendBulkMessageWithCampaign = async (req, res) => {
  try {
    const { sessionId, phoneNumber, message, campaignId } = req.body;

    if (!sessionId || !phoneNumber || !message) {
      return res.status(400).json({
        success: false,
        error: 'sessionId, phoneNumber, and message are required'
      });
    }

    const session = req.app.sessionManager.getSession(sessionId);
    if (!session || !session.isConnected) {
      return res.status(400).json({
        success: false,
        error: 'Specified session not found or not connected'
      });
    }

    // Create campaign if it's the first message
    if (campaignId) {
      try {
        await req.app.database.createBulkCampaign(campaignId, sessionId, message, 1);
      } catch (error) {
        // Campaign might already exist, which is fine
        if (!error.message.includes('UNIQUE constraint failed')) {
          console.error('Error creating campaign:', error);
        }
      }
    }

    // Send the message
    const result = await session.sendMessage(phoneNumber, message);

    // Save to database with campaign ID
    if (result.success) {
      try {
        await req.app.database.saveMessage(
          sessionId,
          phoneNumber,
          message,
          result.status || 'sent',
          null,
          campaignId
        );
      } catch (error) {
        console.error('Error saving message to database:', error);
      }
    }

    res.json({
      success: result.success,
      sessionId: result.sessionId,
      result: {
        status: result.status || 'sent'
      },
      message: result.success ? 'Message sent successfully' : result.error,
      error: result.success ? null : result.error
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

export const completeBulkCampaign = async (req, res) => {
  try {
    const { campaignId, successCount, failedCount } = req.body;

    if (!campaignId || typeof successCount !== 'number' || typeof failedCount !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'campaignId, successCount, and failedCount are required'
      });
    }

    await req.app.database.completeBulkCampaign(campaignId, successCount, failedCount);

    res.json({
      success: true,
      message: 'Bulk campaign completed successfully',
      campaignId,
      successCount,
      failedCount
    });
  } catch (error) {
    console.error('Error completing bulk campaign:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};