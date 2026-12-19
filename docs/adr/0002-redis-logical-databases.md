# ADR 0002: Separate Redis logical databases for cache and queues

- Status: Accepted (Phase 0)
- Context: Cache and BullMQ share a Redis instance but have different connection requirements; BullMQ blocking commands require `maxRetriesPerRequest: null`, while cache requests should retry.
- Decision: Use `REDIS_DB_CACHE=0` for `RedisService` and `REDIS_DB_QUEUE=1` for `QueueConnectionService`, reject equal values during environment validation, and keep two typed clients.
- Consequences: No accidental key collisions or incompatible retry settings; a future Redis Cluster migration requires new connection configuration.
