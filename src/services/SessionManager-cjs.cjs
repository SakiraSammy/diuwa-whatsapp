// CommonJS version of SessionManager.js for binary compatibility
const { WhatsAppSession } = require('./WhatsAppSession-cjs.cjs');
const { SessionUtils } = require('../utils/sessionUtils-cjs.cjs');

class SessionManager {
    constructor(maxSessions = 5) {
        this.sessions = new Map();
        this.maxSessions = maxSessions;

        // Auto-save sessions periodically
        setInterval(() => {
            this.saveSessionRegistry();
        }, 30000); // Every 30 seconds
    }

    async restorePersistedSessions() {
        console.log('🔄 Restoring persisted sessions...');

        try {
            const persistentDirs = await SessionUtils.getPersistentSessionDirectories();

            for (const sessionId of persistentDirs) {
                if (this.sessions.has(sessionId)) {
                    continue; // Already loaded
                }

                console.log(`📱 Restoring session: ${sessionId}`);

                try {
                    // Create session without initializing browser immediately
                    const session = new WhatsAppSession(sessionId, true); // skipInit flag

                    // Check if session has valid Chrome data
                    const metadata = await SessionUtils.getSessionMetadata(sessionId);
                    if (metadata) {
                        this.sessions.set(sessionId, session);

                        // Initialize browser in background
                        session.initialize().catch(error => {
                            console.log(`Session ${sessionId} needs re-authentication: ${error.message}`);
                        });
                    }
                } catch (error) {
                    console.log(`Failed to restore session ${sessionId}: ${error.message}`);
                }
            }

            console.log(`✅ Restored ${this.sessions.size} sessions`);
        } catch (error) {
            console.error('Failed to restore sessions:', error);
        }
    }

    async saveSessionRegistry() {
        if (this.sessions.size > 0) {
            await SessionUtils.saveSessionRegistry(this.sessions);
        }
    }

    async createSession(sessionId) {
        if (this.sessions.size >= this.maxSessions) {
            throw new Error(`Maximum sessions limit reached: ${this.maxSessions}`);
        }

        if (this.sessions.has(sessionId)) {
            throw new Error(`Session ${sessionId} already exists`);
        }

        const session = new WhatsAppSession(sessionId);

        try {
            const initialized = await session.initialize();

            // Store session with the actual sanitized session ID
            this.sessions.set(session.sessionId, session);
            return session;

        } catch (error) {
            console.error(`Session initialization error: ${error.message}`);
            // Store session anyway for QR code access and manual connection
            this.sessions.set(session.sessionId, session);
            return session;
        }
    }

    getSession(sessionId) {
        return this.sessions.get(sessionId);
    }

    async getAllSessions() {
        const sessions = Array.from(this.sessions.values());
        const statuses = await Promise.all(sessions.map(session => session.getStatus()));
        return statuses;
    }

    getConnectedSessions() {
        return Array.from(this.sessions.values())
            .filter(session => session.isConnected);
    }

    async closeSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            await session.close();
            this.sessions.delete(sessionId);

            // Update session registry
            await this.saveSessionRegistry();

            return true;
        }
        return false;
    }

    async deleteSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            // Close the session first
            await session.close();
            this.sessions.delete(sessionId);

            // Clean up session files completely
            await SessionUtils.cleanupSessionDirectory(sessionId);

            // Delete messages from database
            try {
                const database = require('../database-cjs.cjs');
                await database.deleteSessionMessages(sessionId);
            } catch (error) {
                console.warn('Failed to delete session messages from database:', error.message);
            }

            // Update session registry
            await this.saveSessionRegistry();

            return true;
        }
        return false;
    }

    async closeAllSessions() {
        const closePromises = Array.from(this.sessions.values()).map(session => session.close());
        await Promise.all(closePromises);
        this.sessions.clear();
    }

    getAvailableSession() {
        const connectedSessions = this.getConnectedSessions();
        if (connectedSessions.length === 0) {
            return null;
        }

        const randomIndex = Math.floor(Math.random() * connectedSessions.length);
        return connectedSessions[randomIndex];
    }
}

module.exports = { SessionManager };