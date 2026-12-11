import assert from 'node:assert/strict';
import { createRedisConnectionOptions } from '@edmo/shared';

const local = createRedisConnectionOptions({
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6380',
  REDIS_PASSWORD: 'local-secret',
});
assert.deepEqual(local, {
  host: 'localhost',
  port: 6380,
  password: 'local-secret',
  maxRetriesPerRequest: null,
});

const managed = createRedisConnectionOptions({
  REDIS_URL: 'rediss://queue-user:p%40ss%3Aword@redis.internal:6381/2',
});
assert.deepEqual(managed, {
  host: 'redis.internal',
  port: 6381,
  username: 'queue-user',
  password: 'p@ss:word',
  db: 2,
  tls: {},
  maxRetriesPerRequest: null,
});

assert.throws(
  () => createRedisConnectionOptions({ REDIS_URL: 'https://not-redis.example' }),
  /redis:\/\/ or rediss:\/\//,
);
assert.throws(
  () => createRedisConnectionOptions({ REDIS_URL: 'redis://localhost/not-a-db' }),
  /database path/,
);

console.info('Redis URL and local connection configuration verified.');
