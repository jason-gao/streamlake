import Redis from 'redis';
import winston from 'winston';
import config from '@/config';
import { RawDataEvent, ProcessedDataEvent, AggregatedMetrics } from '@/models/types';
import { randomUUID } from 'crypto';

interface WindowState {
  windowStart: Date;
  windowEnd: Date;
  events: RawDataEvent[];
  metrics: Map<string, number>;
}

export class StreamProcessingService {
  private redisClient: Redis.RedisClientType;
  private logger: winston.Logger;
  private readonly INPUT_STREAM = 'data-events';
  private readonly OUTPUT_STREAM = 'processed-events';
  private readonly CONSUMER_GROUP = 'processing-group';
  private readonly CONSUMER_NAME = 'processor-1';

  private windowStates: Map<string, WindowState> = new Map();
  private readonly WINDOW_SIZE_MS = 60000; // 1 minute window

  private isRunning = false;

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
        new winston.transports.File({ filename: 'logs/processing.log' })
      ]
    });
  }

  async connect(): Promise<void> {
    try {
      await this.redisClient.connect();
      await this.setupConsumerGroup();
      this.logger.info('Redis connection established for stream processing');
    } catch (error) {
      this.logger.error('Failed to connect to Redis:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    this.isRunning = false;
    await this.redisClient.disconnect();
  }

  private async setupConsumerGroup(): Promise<void> {
    try {
      await this.redisClient.xGroupCreate(
        this.INPUT_STREAM,
        this.CONSUMER_GROUP,
        '0',
        { MKSTREAM: true }
      );
    } catch (error) {
      if (!error.message.includes('BUSYGROUP')) {
        throw error;
      }
    }
  }

  async startProcessing(): Promise<void> {
    this.isRunning = true;
    this.logger.info('Starting stream processing');

    setInterval(() => {
      this.processWindows();
    }, 30000); // Process windows every 30 seconds

    while (this.isRunning) {
      try {
        const messages = await this.redisClient.xReadGroup(
          this.CONSUMER_GROUP,
          this.CONSUMER_NAME,
          [{ key: this.INPUT_STREAM, id: '>' }],
          { COUNT: 10, BLOCK: 1000 }
        );

        if (messages && messages.length > 0) {
          for (const stream of messages) {
            for (const message of stream.messages) {
              await this.processMessage(message);
            }
          }
        }
      } catch (error) {
        this.logger.error('Error reading from stream:', error);
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
  }

  private async processMessage(message: any): Promise<void> {
    try {
      const data = message.message;
      const rawEvent: RawDataEvent = {
        id: data.eventId,
        timestamp: new Date(data.timestamp),
        source: data.source,
        eventType: data.eventType,
        userId: data.userId || undefined,
        sessionId: data.sessionId || undefined,
        data: JSON.parse(data.data),
        metadata: JSON.parse(data.metadata)
      };

      const processedEvent = await this.processEvent(rawEvent);

      await this.redisClient.xAdd(
        this.OUTPUT_STREAM,
        '*',
        {
          processedEventId: processedEvent.id,
          originalEventId: rawEvent.id,
          processedAt: processedEvent.processedAt.toISOString(),
          processingVersion: processedEvent.processingVersion,
          eventType: processedEvent.eventType,
          source: processedEvent.source,
          data: JSON.stringify(processedEvent.data),
          enrichedData: JSON.stringify(processedEvent.enrichedData || {}),
          qualityScore: (processedEvent.qualityScore || 0).toString()
        }
      );

      this.addToWindow(rawEvent);

      await this.redisClient.xAck(
        this.INPUT_STREAM,
        this.CONSUMER_GROUP,
        message.id
      );

      this.logger.info('Message processed successfully', {
        messageId: message.id,
        eventId: rawEvent.id
      });
    } catch (error) {
      this.logger.error('Error processing message:', error);
    }
  }

  private async processEvent(event: RawDataEvent): Promise<ProcessedDataEvent> {
    const startTime = Date.now();

    const processedEvent: ProcessedDataEvent = {
      ...event,
      processedAt: new Date(),
      processingVersion: '1.0.0',
      enrichedData: await this.enrichEvent(event),
      qualityScore: this.calculateQualityScore(event)
    };

    const processingTime = Date.now() - startTime;
    this.logger.debug('Event processed', {
      eventId: event.id,
      processingTimeMs: processingTime
    });

    return processedEvent;
  }

  private async enrichEvent(event: RawDataEvent): Promise<Record<string, any>> {
    const enrichedData: Record<string, any> = {};

    if (event.eventType === 'page_view') {
      enrichedData.deviceType = this.detectDeviceType(event.metadata?.userAgent);
      enrichedData.isNewSession = this.isNewSession(event.sessionId);
    }

    if (event.eventType === 'purchase') {
      enrichedData.valueCategory = this.categorizeValue(event.data.value);
      enrichedData.isHighValue = event.data.value > 50;
    }

    enrichedData.processedTimestamp = new Date().toISOString();
    enrichedData.dayOfWeek = new Date().getDay();
    enrichedData.hourOfDay = new Date().getHours();

    return enrichedData;
  }

  private calculateQualityScore(event: RawDataEvent): number {
    let score = 100;

    if (!event.userId) score -= 20;
    if (!event.sessionId) score -= 10;
    if (!event.metadata?.ip) score -= 10;
    if (Object.keys(event.data).length === 0) score -= 30;
    if (!event.source) score -= 10;

    return Math.max(0, score);
  }

  private detectDeviceType(userAgent?: string): string {
    if (!userAgent) return 'unknown';
    if (userAgent.includes('Mobile')) return 'mobile';
    if (userAgent.includes('Tablet')) return 'tablet';
    return 'desktop';
  }

  private isNewSession(sessionId?: string): boolean {
    return Math.random() < 0.1;
  }

  private categorizeValue(value: number): string {
    if (value < 10) return 'low';
    if (value < 50) return 'medium';
    return 'high';
  }

  private addToWindow(event: RawDataEvent): void {
    const windowKey = this.getWindowKey(event.timestamp, event.eventType);

    if (!this.windowStates.has(windowKey)) {
      const windowStart = new Date(Math.floor(event.timestamp.getTime() / this.WINDOW_SIZE_MS) * this.WINDOW_SIZE_MS);
      const windowEnd = new Date(windowStart.getTime() + this.WINDOW_SIZE_MS);

      this.windowStates.set(windowKey, {
        windowStart,
        windowEnd,
        events: [],
        metrics: new Map()
      });
    }

    const window = this.windowStates.get(windowKey)!;
    window.events.push(event);
  }

  private getWindowKey(timestamp: Date, eventType: string): string {
    const windowStart = Math.floor(timestamp.getTime() / this.WINDOW_SIZE_MS) * this.WINDOW_SIZE_MS;
    return `${eventType}-${windowStart}`;
  }

  private async processWindows(): Promise<void> {
    const now = Date.now();
    const expiredWindows: string[] = [];

    for (const [windowKey, window] of this.windowStates.entries()) {
      if (window.windowEnd.getTime() < now - this.WINDOW_SIZE_MS) {
        await this.aggregateWindow(window);
        expiredWindows.push(windowKey);
      }
    }

    for (const key of expiredWindows) {
      this.windowStates.delete(key);
    }
  }

  private async aggregateWindow(window: WindowState): Promise<void> {
    if (window.events.length === 0) return;

    const eventType = window.events[0].eventType;
    const uniqueUsers = new Set(window.events.map(e => e.userId).filter(Boolean)).size;
    const avgProcessingTime = 0; // Would calculate from actual processing times
    const errorRate = 0; // Would calculate from failed events

    const aggregatedMetrics: AggregatedMetrics = {
      id: randomUUID(),
      timeWindow: '1m',
      windowStart: window.windowStart,
      windowEnd: window.windowEnd,
      eventType,
      metrics: {
        count: window.events.length,
        uniqueUsers,
        avgProcessingTime,
        errorRate,
        customMetrics: this.calculateCustomMetrics(window.events)
      },
      createdAt: new Date()
    };

    await this.redisClient.xAdd(
      'aggregated-metrics',
      '*',
      {
        metricsId: aggregatedMetrics.id,
        timeWindow: aggregatedMetrics.timeWindow,
        windowStart: aggregatedMetrics.windowStart.toISOString(),
        windowEnd: aggregatedMetrics.windowEnd.toISOString(),
        eventType: aggregatedMetrics.eventType,
        metrics: JSON.stringify(aggregatedMetrics.metrics)
      }
    );

    this.logger.info('Window aggregated', {
      metricsId: aggregatedMetrics.id,
      eventType,
      eventCount: window.events.length,
      uniqueUsers
    });
  }

  private calculateCustomMetrics(events: RawDataEvent[]): Record<string, number> {
    const metrics: Record<string, number> = {};

    metrics.avgValue = events.reduce((sum, e) => sum + (e.data.value || 0), 0) / events.length;
    metrics.mobilePct = events.filter(e => e.source === 'mobile').length / events.length * 100;
    metrics.webPct = events.filter(e => e.source === 'web').length / events.length * 100;

    return metrics;
  }
}