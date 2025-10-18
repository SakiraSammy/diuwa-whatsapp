// CommonJS version of MessageQueue.js for binary compatibility
const Queue = require('bull');
const { createRedisClient } = require('../config/redis-cjs.cjs');

class MessageQueue {
    constructor(sessionManager) {
        this.sessionManager = sessionManager;

        const redisConfig = {
            redis: {
                port: process.env.REDIS_PORT || 6379,
                host: process.env.REDIS_HOST || '127.0.0.1',
            }
        };

        this.queue = new Queue('message processing', redisConfig);

        this.queue.process(this.processMessage.bind(this));

        this.queue.on('completed', (job, result) => {
            console.log(`Job ${job.id} completed:`, result);
        });

        this.queue.on('failed', (job, err) => {
            console.error(`Job ${job.id} failed:`, err.message);
        });
    }

    async processMessage(job) {
        const { phoneNumber, message, sessionId } = job.data;

        try {
            let session;

            if (sessionId) {
                session = this.sessionManager.getSession(sessionId);
            } else {
                session = this.sessionManager.getAvailableSession();
            }

            if (!session || !session.isConnected) {
                throw new Error('No available connected session');
            }

            const minDelay = parseInt(process.env.MESSAGE_DELAY_MIN) || 30000;
            const maxDelay = parseInt(process.env.MESSAGE_DELAY_MAX) || 60000;
            const delay = Math.floor(Math.random() * (maxDelay - minDelay)) + minDelay;

            await new Promise(resolve => setTimeout(resolve, delay));

            const result = await session.sendMessage(phoneNumber, message);

            if (!result.success) {
                throw new Error(result.error);
            }

            return {
                success: true,
                phoneNumber,
                sessionId: result.sessionId,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            console.error('Message processing failed:', error);
            throw error;
        }
    }

    async add(messageData, options = {}) {
        return await this.queue.add(messageData, options);
    }

    async addBulk(jobs) {
        return await this.queue.addBulk(jobs);
    }

    async getStats() {
        const waiting = await this.queue.getWaiting();
        const active = await this.queue.getActive();
        const completed = await this.queue.getCompleted();
        const failed = await this.queue.getFailed();

        return {
            waiting: waiting.length,
            active: active.length,
            completed: completed.length,
            failed: failed.length
        };
    }
}

module.exports = { MessageQueue };