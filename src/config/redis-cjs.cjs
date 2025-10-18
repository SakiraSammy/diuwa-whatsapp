// CommonJS version of redis.js for binary compatibility
const { createClient } = require('redis');

const createRedisClient = () => {
    const client = createClient({
        url: process.env.REDIS_URL || 'redis://localhost:6379'
    });

    client.on('error', (err) => {
        console.error('Redis Client Error', err);
    });

    client.on('connect', () => {
        console.log('Connected to Redis');
    });

    return client;
};

module.exports = { createRedisClient };