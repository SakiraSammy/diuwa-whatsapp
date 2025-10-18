// CommonJS version of database.js for binary compatibility
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Handle both binary and source environments
const __packagedDir = typeof process.pkg !== 'undefined'
    ? path.dirname(process.execPath)
    : __dirname;

class Database {
    constructor() {
        this.db = null;
        this.initDatabase();
    }

    async initDatabase() {
        const dbPath = path.join(process.cwd(), 'data', 'messages.db');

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

            const createIndexes = `
                CREATE INDEX IF NOT EXISTS idx_session_timestamp ON message_history(session_id, timestamp DESC);
                CREATE INDEX IF NOT EXISTS idx_phone_timestamp ON message_history(phone_number, timestamp DESC);
                CREATE INDEX IF NOT EXISTS idx_status ON message_history(status);
            `;

            this.db.run(createMessageHistoryTable, (err) => {
                if (err) {
                    console.error('Error creating message_history table:', err);
                    reject(err);
                } else {
                    this.db.exec(createIndexes, (err) => {
                        if (err) {
                            console.error('Error creating indexes:', err);
                            reject(err);
                        } else {
                            console.log('✅ Database tables and indexes created successfully');
                            resolve();
                        }
                    });
                }
            });
        });
    }

    async saveMessage(sessionId, phoneNumber, message, status = 'sent', errorMessage = null) {
        return new Promise((resolve, reject) => {
            const query = `
                INSERT INTO message_history (session_id, phone_number, message, status, error_message)
                VALUES (?, ?, ?, ?, ?)
            `;

            this.db.run(query, [sessionId, phoneNumber, message, status, errorMessage], function(err) {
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
const database = new Database();
module.exports = database;