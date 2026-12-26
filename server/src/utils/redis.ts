import Redis from 'ioredis';
import dotenv from 'dotenv';
dotenv.config();

const redisUrl = process.env.REDIS_URL;
const hasRedis = !!redisUrl && redisUrl.length > 0;

function createRedisClient(name: string): Redis {
  if (!hasRedis) {
    // Create a dummy client that won't connect
    const client = new Redis({ lazyConnect: true, maxRetriesPerRequest: 0, retryStrategy: () => null });
    client.on('error', () => {}); // Suppress errors
    return client;
  }
  const client = new Redis(redisUrl!, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 3000),
    lazyConnect: true,
  });
  client.on('error', (err) => {
    console.warn(`Redis ${name} error:`, err.message);
  });
  return client;
}

export const redisPub = createRedisClient('pub');
export const redisSub = createRedisClient('sub');
export const redis = createRedisClient('cache');

export async function connectRedis() {
  if (!hasRedis) {
    console.log('No REDIS_URL configured, running without Redis (single-instance mode)');
    return;
  }
  try {
    await Promise.all([redisPub.connect(), redisSub.connect(), redis.connect()]);
    console.log('Redis connected (pub + sub + cache)');
  } catch (err) {
    console.warn('Redis connection failed, running without Redis:', (err as Error).message);
  }
}

// Rate limiter using Redis sliding window
export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number }> {
  const now = Date.now();
  const windowStart = now - windowSeconds * 1000;

  const pipeline = redis.pipeline();
  pipeline.zremrangebyscore(key, 0, windowStart);
  pipeline.zadd(key, now.toString(), `${now}-${Math.random()}`);
  pipeline.zcard(key);
  pipeline.expire(key, windowSeconds);

  const results = await pipeline.exec();
  const count = (results?.[2]?.[1] as number) || 0;

  return {
    allowed: count <= maxRequests,
    remaining: Math.max(0, maxRequests - count),
  };
}
