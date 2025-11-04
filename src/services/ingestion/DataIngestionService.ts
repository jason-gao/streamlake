import Redis from 'redis';
import { randomUUID } from 'crypto';
import winston from 'winston';
import config from '@/config';
import { RawDataEvent } from '@/models/types';

export class DataIngestionService {
  private redisClient: Redis.RedisClientType;
  private logger: winston.Logger;
  private readonly STREAM_KEY = 'data-events';

  constructor() {
    this.redisClient = Redis.createClient({
      socket: {
        host: config.redis.host,
        port: config.redis.port
      },
      password: config.redis.password
    });

    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ filename: 'logs/ingestion.log' })
      ]
    });
  }

  async connect(): Promise<void> {
    try {
      await this.redisClient.connect();
      this.logger.info('Redis connection established for data ingestion');
    } catch (error) {
      this.logger.error('Failed to connect to Redis:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    await this.redisClient.disconnect();
  }

  async ingestEvent(eventData: Omit<RawDataEvent, 'id' | 'timestamp'>): Promise<string> {
    const event: RawDataEvent = {
      id: randomUUID(),
      timestamp: new Date(),
      ...eventData
    };

    try {
      const streamId = await this.redisClient.xAdd(
        this.STREAM_KEY,
        '*',
        {
          eventId: event.id,
          source: event.source,
          eventType: event.eventType,
          userId: event.userId || '',
          sessionId: event.sessionId || '',
          data: JSON.stringify(event.data),
          metadata: JSON.stringify(event.metadata || {}),
          timestamp: event.timestamp.toISOString()
        }
      );

      this.logger.info('Event ingested successfully', {
        eventId: event.id,
        streamId,
        source: event.source,
        eventType: event.eventType
      });

      return streamId;
    } catch (error) {
      this.logger.error('Failed to ingest event:', error);
      throw error;
    }
  }

  async getStreamInfo(): Promise<any> {
    try {
      return await this.redisClient.xInfoStream(this.STREAM_KEY);
    } catch (error) {
      this.logger.error('Failed to get stream info:', error);
      return null;
    }
  }

  generateMockData(count: number = 10): Array<Omit<RawDataEvent, 'id' | 'timestamp'>> {
    const mockEvents: Array<Omit<RawDataEvent, 'id' | 'timestamp'>> = [];
    const eventTypes = ['page_view', 'click', 'purchase', 'signup', 'login'];
    const sources = ['web', 'mobile', 'api'];

    for (let i = 0; i < count; i++) {
      mockEvents.push({
        source: sources[Math.floor(Math.random() * sources.length)],
        eventType: eventTypes[Math.floor(Math.random() * eventTypes.length)],
        userId: `user_${Math.floor(Math.random() * 1000)}`,
        sessionId: `session_${Math.floor(Math.random() * 100)}`,
        data: {
          page: `/page${Math.floor(Math.random() * 10)}`,
          duration: Math.floor(Math.random() * 30000),
          value: Math.random() * 100
        },
        metadata: {
          ip: `192.168.1.${Math.floor(Math.random() * 255)}`,
          userAgent: 'Mozilla/5.0...',
          referer: 'https://example.com'
        }
      });
    }

    return mockEvents;
  }

  async startMockDataGeneration(intervalMs: number = 5000): Promise<void> {
    this.logger.info('Starting mock data generation');

    setInterval(async () => {
      try {
        const mockEvents = this.generateMockData(5);
        for (const event of mockEvents) {
          await this.ingestEvent(event);
        }
      } catch (error) {
        this.logger.error('Error generating mock data:', error);
      }
    }, intervalMs);
  }
}