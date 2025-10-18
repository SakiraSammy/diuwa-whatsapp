// Mock database for binary compatibility (in-memory storage)
class MockDatabase {
    constructor() {
        this.messages = [];
        this.isConnected = false;
        this.initDatabase();
    }

    async initDatabase() {
        console.log('📊 Mock database connected (in-memory)');
        this.isConnected = true;
        return Promise.resolve();
    }

    async createTables() {
        console.log('✅ Mock database tables created');
        return Promise.resolve();
    }

    async saveMessage(sessionId, phoneNumber, message, status = 'sent', errorMessage = null) {
        const messageRecord = {
            id: this.messages.length + 1,
            sessionId,
            phoneNumber,
            message,
            status,
            errorMessage,
            timestamp: new Date().toISOString(),
            createdAt: new Date().toISOString()
        };

        this.messages.push(messageRecord);
        return Promise.resolve(messageRecord);
    }

    async getMessageHistory(sessionId = null, limit = 50, offset = 0) {
        let filtered = this.messages;

        if (sessionId) {
            filtered = this.messages.filter(msg => msg.sessionId === sessionId);
        }

        // Sort by timestamp desc and apply pagination
        filtered.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const paginated = filtered.slice(offset, offset + limit);

        return Promise.resolve(paginated);
    }

    async getMessageCount(sessionId = null) {
        if (sessionId) {
            return Promise.resolve(this.messages.filter(msg => msg.sessionId === sessionId).length);
        }
        return Promise.resolve(this.messages.length);
    }

    async getMessagesByPhoneNumber(phoneNumber, limit = 50, offset = 0) {
        const filtered = this.messages.filter(msg => msg.phoneNumber === phoneNumber);
        filtered.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const paginated = filtered.slice(offset, offset + limit);

        return Promise.resolve(paginated);
    }

    async updateMessageStatus(messageId, status, errorMessage = null) {
        const message = this.messages.find(msg => msg.id === messageId);
        if (message) {
            message.status = status;
            message.errorMessage = errorMessage;
            return Promise.resolve({ id: messageId, status, errorMessage });
        }
        return Promise.reject(new Error('Message not found'));
    }

    async deleteOldMessages(daysOld = 30) {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - daysOld);

        const initialCount = this.messages.length;
        this.messages = this.messages.filter(msg => new Date(msg.timestamp) > cutoffDate);
        const deletedCount = initialCount - this.messages.length;

        console.log(`🗑️ Deleted ${deletedCount} old messages (older than ${daysOld} days)`);
        return Promise.resolve(deletedCount);
    }

    async getStats() {
        const totalMessages = this.messages.length;
        const sessionIds = [...new Set(this.messages.map(msg => msg.sessionId))];
        const phoneNumbers = [...new Set(this.messages.map(msg => msg.phoneNumber))];

        const deliveredCount = this.messages.filter(msg => msg.status === 'delivered').length;
        const sentCount = this.messages.filter(msg => msg.status === 'sent').length;
        const failedCount = this.messages.filter(msg => msg.status === 'failed').length;

        const lastMessage = this.messages.length > 0
            ? this.messages.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
            : null;

        return Promise.resolve({
            totalMessages,
            totalSessions: sessionIds.length,
            uniqueNumbers: phoneNumbers.length,
            deliveredCount,
            sentCount,
            failedCount,
            lastMessageTime: lastMessage ? lastMessage.timestamp : null
        });
    }

    async deleteSessionMessages(sessionId) {
        const initialCount = this.messages.length;
        this.messages = this.messages.filter(msg => msg.sessionId !== sessionId);
        const deletedCount = initialCount - this.messages.length;

        console.log(`🗑️ Deleted ${deletedCount} messages for session ${sessionId}`);
        return Promise.resolve(deletedCount);
    }

    async close() {
        console.log('📊 Mock database connection closed');
        this.isConnected = false;
        return Promise.resolve();
    }
}

// Create a singleton instance
const database = new MockDatabase();
module.exports = database;