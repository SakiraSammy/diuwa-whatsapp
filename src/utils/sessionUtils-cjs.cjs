// CommonJS version of sessionUtils.js for binary compatibility
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs').promises;
const path = require('path');

class SessionUtils {
    static generateSecureSessionId() {
        const timestamp = Date.now();
        const randomId = uuidv4();
        const hash = crypto.createHash('sha256').update(`${timestamp}-${randomId}`).digest('hex').substring(0, 16);
        return `wa-${hash}`;
    }

    static generateSessionSecret() {
        return crypto.randomBytes(32).toString('hex');
    }

    static async createSessionDirectory(sessionId) {
        const sessionDir = path.join(process.cwd(), 'chrome-data', sessionId);

        try {
            await fs.mkdir(sessionDir, { recursive: true });

            // Create session metadata
            const metadata = {
                sessionId,
                createdAt: new Date().toISOString(),
                secret: this.generateSessionSecret(),
                userAgent: null, // Will be set when session is created
                lastActivity: new Date().toISOString()
            };

            await fs.writeFile(
                path.join(sessionDir, 'session.json'),
                JSON.stringify(metadata, null, 2)
            );

            return sessionDir;
        } catch (error) {
            console.error(`Failed to create session directory for ${sessionId}:`, error);
            throw error;
        }
    }

    static async getSessionMetadata(sessionId) {
        const sessionDir = path.join(process.cwd(), 'chrome-data', sessionId);
        const metadataPath = path.join(sessionDir, 'session.json');

        try {
            const data = await fs.readFile(metadataPath, 'utf8');
            return JSON.parse(data);
        } catch (error) {
            return null;
        }
    }

    static async updateSessionMetadata(sessionId, updates) {
        const sessionDir = path.join(process.cwd(), 'chrome-data', sessionId);
        const metadataPath = path.join(sessionDir, 'session.json');

        try {
            const existing = await this.getSessionMetadata(sessionId);
            if (!existing) return false;

            const updated = {
                ...existing,
                ...updates,
                lastActivity: new Date().toISOString()
            };

            await fs.writeFile(metadataPath, JSON.stringify(updated, null, 2));
            return true;
        } catch (error) {
            console.error(`Failed to update session metadata for ${sessionId}:`, error);
            return false;
        }
    }

    static async cleanupSessionDirectory(sessionId) {
        const sessionDir = path.join(process.cwd(), 'chrome-data', sessionId);

        try {
            // Check if directory exists
            try {
                await fs.access(sessionDir);
            } catch (error) {
                console.log(`Session directory ${sessionDir} does not exist, no cleanup needed`);
                return true;
            }

            // Remove the entire session directory
            await fs.rm(sessionDir, { recursive: true, force: true });
            console.log(`✅ Cleaned up session directory: ${sessionDir}`);

            // Also clean up from the sessions registry if it exists
            try {
                const registryPath = path.join(process.cwd(), 'chrome-data', 'sessions.json');
                const registry = await this.loadSessionRegistry();
                const updatedRegistry = registry.filter(session => session.sessionId !== sessionId);

                if (updatedRegistry.length !== registry.length) {
                    await fs.writeFile(registryPath, JSON.stringify(updatedRegistry, null, 2));
                    console.log(`✅ Removed ${sessionId} from sessions registry`);
                }
            } catch (registryError) {
                console.warn('Could not update sessions registry:', registryError.message);
            }

            return true;
        } catch (error) {
            console.error(`❌ Failed to cleanup session directory for ${sessionId}:`, error);
            return false;
        }
    }

    static validateSessionId(sessionId) {
        // Validate session ID format and prevent directory traversal
        // Allow our generated format: wa-<text>-<hex>-<hex> or wa-<hex>
        const validPatterns = [
            /^wa-[a-f0-9]{16}$/, // Original format
            /^wa-[a-zA-Z0-9\-_]{3,50}-[a-f0-9]{8,16}-[a-f0-9]{8,16}$/, // New format with name
            /^wa-[a-zA-Z0-9\-_]{3,50}$/ // Simple format
        ];

        // Check if it matches any valid pattern and doesn't contain dangerous characters
        const isValidFormat = validPatterns.some(pattern => pattern.test(sessionId));
        const hasNoTraversal = !sessionId.includes('..') && !sessionId.includes('/') && !sessionId.includes('\\');

        return isValidFormat && hasNoTraversal;
    }

    static sanitizeSessionId(userInput) {
        // If user provides custom session name, sanitize it
        if (!userInput) {
            return this.generateSecureSessionId();
        }

        // Remove dangerous characters and limit length
        const sanitized = userInput
            .replace(/[^a-zA-Z0-9-_]/g, '')
            .substring(0, 32);

        if (sanitized.length < 3) {
            return this.generateSecureSessionId();
        }

        return `wa-${sanitized}-${crypto.randomBytes(4).toString('hex')}`;
    }

    static async saveSessionRegistry(sessions) {
        const registryPath = path.join(process.cwd(), 'chrome-data', 'sessions.json');

        try {
            // Create chrome-data directory if it doesn't exist
            await fs.mkdir(path.join(process.cwd(), 'chrome-data'), { recursive: true });

            const sessionList = Array.from(sessions.keys()).map(sessionId => ({
                sessionId,
                createdAt: new Date().toISOString(),
                isPersistent: true
            }));

            await fs.writeFile(registryPath, JSON.stringify(sessionList, null, 2));
            console.log(`Saved ${sessionList.length} sessions to registry`);
        } catch (error) {
            console.error('Failed to save session registry:', error);
        }
    }

    static async loadSessionRegistry() {
        const registryPath = path.join(process.cwd(), 'chrome-data', 'sessions.json');

        try {
            const data = await fs.readFile(registryPath, 'utf8');
            const sessionList = JSON.parse(data);

            console.log(`Found ${sessionList.length} persisted sessions`);
            return sessionList;
        } catch (error) {
            console.log('No existing session registry found');
            return [];
        }
    }

    static async getPersistentSessionDirectories() {
        const chromeDataDir = path.join(process.cwd(), 'chrome-data');

        try {
            const items = await fs.readdir(chromeDataDir);
            const sessionDirs = [];

            for (const item of items) {
                const itemPath = path.join(chromeDataDir, item);
                const stat = await fs.stat(itemPath);

                // Check if it's a directory and follows session naming pattern
                if (stat.isDirectory() && item.startsWith('wa-')) {
                    const metadataPath = path.join(itemPath, 'session.json');
                    try {
                        await fs.access(metadataPath);
                        sessionDirs.push(item);
                    } catch (e) {
                        // No session metadata, skip
                    }
                }
            }

            console.log(`Found ${sessionDirs.length} session directories with metadata`);
            return sessionDirs;
        } catch (error) {
            console.log('Chrome data directory not found');
            return [];
        }
    }
}

module.exports = { SessionUtils };