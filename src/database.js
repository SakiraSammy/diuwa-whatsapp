import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

// Handle both binary and source environments
const __filename = typeof process.pkg !== 'undefined'
    ? global.__filename || __filename
    : fileURLToPath(import.meta.url);
const __dirname = typeof process.pkg !== 'undefined'
    ? global.__dirname || path.dirname(__filename)
    : path.dirname(__filename);

class Database {
    constructor() {
        this.db = null;
        this.initDatabase();
    }

    async initDatabase() {
        const dbPath = path.join(__dirname, '..', 'data', 'messages.db');

        return new Promise((resolve, reject) => {
            this.db = new sqlite3.Database(dbPath, (err) => {
                if (err) {
                    console.error('Error opening database:', err);
                    reject(err);
                } else {
                    console.log('📊 SQLite database connected');
                    this.createTables().then(resolve).catch(reject);
                }
            });
        });
    }

    async createTables() {
        return new Promise((resolve, reject) => {
            const createMessageHistoryTable = `
                CREATE TABLE IF NOT EXISTS message_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    phone_number TEXT NOT NULL,
                    message TEXT NOT NULL,
                    status TEXT DEFAULT 'sent',
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    error_message TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `;

            const createBulkCampaignsTable = `
                CREATE TABLE IF NOT EXISTS bulk_campaigns (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    campaign_id TEXT UNIQUE NOT NULL,
                    session_id TEXT NOT NULL,
                    message TEXT NOT NULL,
                    total_recipients INTEGER NOT NULL,
                    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    completed_at DATETIME,
                    status TEXT DEFAULT 'in_progress',
                    success_count INTEGER DEFAULT 0,
                    failed_count INTEGER DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `;

            this.db.run(createMessageHistoryTable, (err) => {
                if (err) {
                    console.error('Error creating message_history table:', err);
                    reject(err);
                } else {
                    this.db.run(createBulkCampaignsTable, (err) => {
                        if (err) {
                            console.error('Error creating bulk_campaigns table:', err);
                            reject(err);
                        } else {
                            this.migrateDatabase().then(() => {
                                this.createIndexes().then(resolve).catch(reject);
                            }).catch(reject);
                        }
                    });
                }
            });
        });
    }

    async migrateDatabase() {
        return new Promise((resolve, reject) => {
            // Check if bulk_campaign_id column exists
            this.db.get("PRAGMA table_info(message_history)", (err, result) => {
                if (err) {
                    console.error('Error checking table info:', err);
                    reject(err);
                    return;
                }

                // Get all columns
                this.db.all("PRAGMA table_info(message_history)", (err, columns) => {
                    if (err) {
                        console.error('Error getting table info:', err);
                        reject(err);
                        return;
                    }

                    const hasBulkCampaignId = columns.some(col => col.name === 'bulk_campaign_id');

                    if (!hasBulkCampaignId) {
                        console.log('📦 Migrating database: Adding bulk_campaign_id column...');
                        this.db.run("ALTER TABLE message_history ADD COLUMN bulk_campaign_id TEXT", (err) => {
                            if (err) {
                                console.error('Error adding bulk_campaign_id column:', err);
                                reject(err);
                            } else {
                                console.log('✅ Database migration completed');
                                resolve();
                            }
                        });
                    } else {
                        resolve();
                    }
                });
            });
        });
    }

    async createIndexes() {
        return new Promise((resolve, reject) => {
            const createIndexes = `
                CREATE INDEX IF NOT EXISTS idx_session_timestamp ON message_history(session_id, timestamp DESC);
                CREATE INDEX IF NOT EXISTS idx_phone_timestamp ON message_history(phone_number, timestamp DESC);
                CREATE INDEX IF NOT EXISTS idx_status ON message_history(status);
                CREATE INDEX IF NOT EXISTS idx_bulk_campaign ON message_history(bulk_campaign_id);
                CREATE INDEX IF NOT EXISTS idx_campaign_session ON bulk_campaigns(session_id, started_at DESC);
                CREATE INDEX IF NOT EXISTS idx_campaign_status ON bulk_campaigns(status);
            `;

            this.db.exec(createIndexes, (err) => {
                if (err) {
                    console.error('Error creating indexes:', err);
                    reject(err);
                } else {
                    console.log('✅ Database tables and indexes created successfully');
                    resolve();
                }
            });
        });
    }

    async saveMessage(sessionId, phoneNumber, message, status = 'sent', errorMessage = null, bulkCampaignId = null) {
        return new Promise((resolve, reject) => {
            const query = `
                INSERT INTO message_history (session_id, phone_number, message, status, error_message, bulk_campaign_id)
                VALUES (?, ?, ?, ?, ?, ?)
            `;

            this.db.run(query, [sessionId, phoneNumber, message, status, errorMessage, bulkCampaignId], function(err) {
                if (err) {
                    console.error('Error saving message to database:', err);
                    reject(err);
                } else {
                    resolve({
                        id: this.lastID,
                        sessionId,
                        phoneNumber,
                        message,
                        status,
                        errorMessage,
                        bulkCampaignId,
                        timestamp: new Date().toISOString()
                    });
                }
            });
        });
    }

    async getMessageHistory(sessionId = null, limit = 50, offset = 0) {
        return new Promise((resolve, reject) => {
            let query = `
                SELECT * FROM message_history
                ${sessionId ? 'WHERE session_id = ?' : ''}
                ORDER BY timestamp DESC
                LIMIT ? OFFSET ?
            `;

            const params = sessionId ? [sessionId, limit, offset] : [limit, offset];

            this.db.all(query, params, (err, rows) => {
                if (err) {
                    console.error('Error fetching message history:', err);
                    reject(err);
                } else {
                    const messages = rows.map(row => ({
                        id: row.id,
                        sessionId: row.session_id,
                        phoneNumber: row.phone_number,
                        message: row.message,
                        status: row.status,
                        timestamp: row.timestamp,
                        errorMessage: row.error_message,
                        createdAt: row.created_at
                    }));
                    resolve(messages);
                }
            });
        });
    }

    async getMessageCount(sessionId = null) {
        return new Promise((resolve, reject) => {
            let query = `
                SELECT COUNT(*) as count FROM message_history
                ${sessionId ? 'WHERE session_id = ?' : ''}
            `;

            const params = sessionId ? [sessionId] : [];

            this.db.get(query, params, (err, row) => {
                if (err) {
                    console.error('Error getting message count:', err);
                    reject(err);
                } else {
                    resolve(row.count);
                }
            });
        });
    }

    async getMessagesByPhoneNumber(phoneNumber, limit = 50, offset = 0) {
        return new Promise((resolve, reject) => {
            const query = `
                SELECT * FROM message_history
                WHERE phone_number = ?
                ORDER BY timestamp DESC
                LIMIT ? OFFSET ?
            `;

            this.db.all(query, [phoneNumber, limit, offset], (err, rows) => {
                if (err) {
                    console.error('Error fetching messages by phone number:', err);
                    reject(err);
                } else {
                    const messages = rows.map(row => ({
                        id: row.id,
                        sessionId: row.session_id,
                        phoneNumber: row.phone_number,
                        message: row.message,
                        status: row.status,
                        timestamp: row.timestamp,
                        errorMessage: row.error_message,
                        createdAt: row.created_at
                    }));
                    resolve(messages);
                }
            });
        });
    }

    async updateMessageStatus(messageId, status, errorMessage = null) {
        return new Promise((resolve, reject) => {
            const query = `
                UPDATE message_history
                SET status = ?, error_message = ?
                WHERE id = ?
            `;

            this.db.run(query, [status, errorMessage, messageId], function(err) {
                if (err) {
                    console.error('Error updating message status:', err);
                    reject(err);
                } else {
                    resolve({ id: messageId, status, errorMessage });
                }
            });
        });
    }

    async deleteOldMessages(daysOld = 30) {
        return new Promise((resolve, reject) => {
            const query = `
                DELETE FROM message_history
                WHERE timestamp < datetime('now', '-' || ? || ' days')
            `;

            this.db.run(query, [daysOld], function(err) {
                if (err) {
                    console.error('Error deleting old messages:', err);
                    reject(err);
                } else {
                    console.log(`🗑️ Deleted ${this.changes} old messages (older than ${daysOld} days)`);
                    resolve(this.changes);
                }
            });
        });
    }

    async getStats() {
        return new Promise((resolve, reject) => {
            const query = `
                SELECT
                    COUNT(*) as total_messages,
                    COUNT(DISTINCT session_id) as total_sessions,
                    COUNT(DISTINCT phone_number) as unique_numbers,
                    SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) as delivered_count,
                    SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent_count,
                    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
                    MAX(timestamp) as last_message_time
                FROM message_history
            `;

            this.db.get(query, [], (err, row) => {
                if (err) {
                    console.error('Error getting database stats:', err);
                    reject(err);
                } else {
                    resolve({
                        totalMessages: row.total_messages,
                        totalSessions: row.total_sessions,
                        uniqueNumbers: row.unique_numbers,
                        deliveredCount: row.delivered_count,
                        sentCount: row.sent_count,
                        failedCount: row.failed_count,
                        lastMessageTime: row.last_message_time
                    });
                }
            });
        });
    }

    async deleteSessionMessages(sessionId) {
        return new Promise((resolve, reject) => {
            const query = `
                DELETE FROM message_history
                WHERE session_id = ?
            `;

            this.db.run(query, [sessionId], function(err) {
                if (err) {
                    console.error('Error deleting session messages:', err);
                    reject(err);
                } else {
                    console.log(`🗑️ Deleted ${this.changes} messages for session ${sessionId}`);
                    resolve(this.changes);
                }
            });
        });
    }

    // Bulk Campaign Methods
    async createBulkCampaign(campaignId, sessionId, message, totalRecipients) {
        return new Promise((resolve, reject) => {
            const query = `
                INSERT INTO bulk_campaigns (campaign_id, session_id, message, total_recipients)
                VALUES (?, ?, ?, ?)
            `;

            this.db.run(query, [campaignId, sessionId, message, totalRecipients], function(err) {
                if (err) {
                    console.error('Error creating bulk campaign:', err);
                    reject(err);
                } else {
                    resolve({
                        id: this.lastID,
                        campaignId,
                        sessionId,
                        message,
                        totalRecipients,
                        startedAt: new Date().toISOString(),
                        status: 'in_progress'
                    });
                }
            });
        });
    }

    async updateBulkCampaignProgress(campaignId, successCount, failedCount) {
        return new Promise((resolve, reject) => {
            const query = `
                UPDATE bulk_campaigns
                SET success_count = ?, failed_count = ?
                WHERE campaign_id = ?
            `;

            this.db.run(query, [successCount, failedCount, campaignId], function(err) {
                if (err) {
                    console.error('Error updating bulk campaign progress:', err);
                    reject(err);
                } else {
                    resolve({ campaignId, successCount, failedCount });
                }
            });
        });
    }

    async completeBulkCampaign(campaignId, successCount, failedCount) {
        return new Promise((resolve, reject) => {
            const query = `
                UPDATE bulk_campaigns
                SET success_count = ?, failed_count = ?, status = 'completed', completed_at = CURRENT_TIMESTAMP
                WHERE campaign_id = ?
            `;

            this.db.run(query, [successCount, failedCount, campaignId], function(err) {
                if (err) {
                    console.error('Error completing bulk campaign:', err);
                    reject(err);
                } else {
                    resolve({ campaignId, successCount, failedCount, status: 'completed' });
                }
            });
        });
    }

    async getBulkCampaigns(sessionId = null, limit = 50, offset = 0) {
        return new Promise((resolve, reject) => {
            let query = `
                SELECT * FROM bulk_campaigns
                ${sessionId ? 'WHERE session_id = ?' : ''}
                ORDER BY started_at DESC
                LIMIT ? OFFSET ?
            `;

            const params = sessionId ? [sessionId, limit, offset] : [limit, offset];

            this.db.all(query, params, (err, rows) => {
                if (err) {
                    console.error('Error fetching bulk campaigns:', err);
                    reject(err);
                } else {
                    const campaigns = rows.map(row => ({
                        id: row.id,
                        campaignId: row.campaign_id,
                        sessionId: row.session_id,
                        message: row.message,
                        totalRecipients: row.total_recipients,
                        startedAt: row.started_at,
                        completedAt: row.completed_at,
                        status: row.status,
                        successCount: row.success_count,
                        failedCount: row.failed_count,
                        successRate: row.total_recipients > 0 ? ((row.success_count / row.total_recipients) * 100).toFixed(1) : '0.0'
                    }));
                    resolve(campaigns);
                }
            });
        });
    }

    async getBulkCampaignDetails(campaignId) {
        return new Promise((resolve, reject) => {
            const campaignQuery = `SELECT * FROM bulk_campaigns WHERE campaign_id = ?`;
            const messagesQuery = `
                SELECT * FROM message_history
                WHERE bulk_campaign_id = ?
                ORDER BY timestamp DESC
            `;

            this.db.get(campaignQuery, [campaignId], (err, campaign) => {
                if (err) {
                    console.error('Error fetching bulk campaign details:', err);
                    reject(err);
                } else if (!campaign) {
                    reject(new Error('Campaign not found'));
                } else {
                    this.db.all(messagesQuery, [campaignId], (err, messages) => {
                        if (err) {
                            console.error('Error fetching campaign messages:', err);
                            reject(err);
                        } else {
                            resolve({
                                campaign: {
                                    id: campaign.id,
                                    campaignId: campaign.campaign_id,
                                    sessionId: campaign.session_id,
                                    message: campaign.message,
                                    totalRecipients: campaign.total_recipients,
                                    startedAt: campaign.started_at,
                                    completedAt: campaign.completed_at,
                                    status: campaign.status,
                                    successCount: campaign.success_count,
                                    failedCount: campaign.failed_count,
                                    successRate: campaign.total_recipients > 0 ?
                                        ((campaign.success_count / campaign.total_recipients) * 100).toFixed(1) : '0.0'
                                },
                                messages: messages.map(msg => ({
                                    id: msg.id,
                                    phoneNumber: msg.phone_number,
                                    message: msg.message,
                                    status: msg.status,
                                    timestamp: msg.timestamp,
                                    errorMessage: msg.error_message
                                }))
                            });
                        }
                    });
                }
            });
        });
    }

    async getBulkStats(sessionId = null, days = 30) {
        return new Promise((resolve, reject) => {
            let query = `
                SELECT
                    COUNT(*) as total_campaigns,
                    SUM(total_recipients) as total_messages_sent,
                    SUM(success_count) as total_delivered,
                    SUM(failed_count) as total_failed,
                    AVG(CASE WHEN total_recipients > 0 THEN (success_count * 100.0 / total_recipients) ELSE 0 END) as avg_success_rate,
                    COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_campaigns,
                    COUNT(CASE WHEN status = 'in_progress' THEN 1 END) as active_campaigns
                FROM bulk_campaigns
                WHERE started_at >= datetime('now', '-' || ? || ' days')
                ${sessionId ? 'AND session_id = ?' : ''}
            `;

            const params = sessionId ? [days, sessionId] : [days];

            this.db.get(query, params, (err, row) => {
                if (err) {
                    console.error('Error getting bulk stats:', err);
                    reject(err);
                } else {
                    resolve({
                        totalCampaigns: row.total_campaigns || 0,
                        totalMessagesSent: row.total_messages_sent || 0,
                        totalDelivered: row.total_delivered || 0,
                        totalFailed: row.total_failed || 0,
                        avgSuccessRate: row.avg_success_rate ? parseFloat(row.avg_success_rate).toFixed(1) : '0.0',
                        completedCampaigns: row.completed_campaigns || 0,
                        activeCampaigns: row.active_campaigns || 0,
                        period: `${days} days`
                    });
                }
            });
        });
    }

    async close() {
        return new Promise((resolve) => {
            if (this.db) {
                this.db.close((err) => {
                    if (err) {
                        console.error('Error closing database:', err);
                    } else {
                        console.log('📊 Database connection closed');
                    }
                    resolve();
                });
            } else {
                resolve();
            }
        });
    }
}

// Create a singleton instance
export const database = new Database();
export default database;