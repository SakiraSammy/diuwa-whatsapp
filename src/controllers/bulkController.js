import database from '../database.js';

export const getBulkCampaigns = async (req, res) => {
  try {
    const sessionId = req.query.sessionId || null;
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;

    const campaigns = await database.getBulkCampaigns(sessionId, limit, offset);

    res.json({
      success: true,
      campaigns,
      count: campaigns.length,
      pagination: {
        limit,
        offset,
        hasMore: campaigns.length === limit
      }
    });
  } catch (error) {
    console.error('Error fetching bulk campaigns:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

export const getBulkCampaignDetails = async (req, res) => {
  try {
    const { campaignId } = req.params;

    if (!campaignId) {
      return res.status(400).json({
        success: false,
        error: 'Campaign ID is required'
      });
    }

    const campaignDetails = await database.getBulkCampaignDetails(campaignId);

    res.json({
      success: true,
      ...campaignDetails
    });
  } catch (error) {
    console.error('Error fetching bulk campaign details:', error);

    if (error.message === 'Campaign not found') {
      return res.status(404).json({
        success: false,
        error: 'Campaign not found'
      });
    }

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

export const getBulkStats = async (req, res) => {
  try {
    const sessionId = req.query.sessionId || null;
    const days = parseInt(req.query.days) || 30;

    // Validate days parameter
    if (days < 1 || days > 365) {
      return res.status(400).json({
        success: false,
        error: 'Days must be between 1 and 365'
      });
    }

    const stats = await database.getBulkStats(sessionId, days);

    res.json({
      success: true,
      stats,
      query: {
        sessionId: sessionId || 'all_sessions',
        days
      }
    });
  } catch (error) {
    console.error('Error fetching bulk stats:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};