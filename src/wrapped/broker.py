"""RabbitMQ topology, shared by the API (publisher) and the worker (consumer).

wrapped (direct exchange)
  ├─ "job"   -> wrapped.jobs        (work queue, consumers ack after storing the result)
  ├─ "retry" -> wrapped.jobs.retry  (no consumers; message TTL dead-letters back to "job")
  └─ "dead"  -> wrapped.jobs.dead   (jobs that failed MAX_ATTEMPTS times, kept for a week)
"""
from . import settings as s

QUEUES = {
    s.QUEUE: ("job", {"x-queue-type": "quorum", "x-dead-letter-exchange": s.EXCHANGE,
                      "x-dead-letter-routing-key": "dead"}),
    s.RETRY_QUEUE: ("retry", {"x-queue-type": "quorum", "x-message-ttl": s.RETRY_DELAY_MS,
                              "x-dead-letter-exchange": s.EXCHANGE, "x-dead-letter-routing-key": "job"}),
    s.DEAD_QUEUE: ("dead", {"x-queue-type": "quorum", "x-message-ttl": 7 * 24 * 3600 * 1000}),
}


def declare_pika(channel) -> None:
    channel.exchange_declare(s.EXCHANGE, exchange_type="direct", durable=True)
    for name, (key, args) in QUEUES.items():
        channel.queue_declare(name, durable=True, arguments=args)
        channel.queue_bind(name, s.EXCHANGE, routing_key=key)


async def declare_aio(channel):
    import aio_pika
    ex = await channel.declare_exchange(s.EXCHANGE, aio_pika.ExchangeType.DIRECT, durable=True)
    queues = {}
    for name, (key, args) in QUEUES.items():
        q = await channel.declare_queue(name, durable=True, arguments=args)
        await q.bind(ex, routing_key=key)
        queues[name] = q
    return ex, queues
