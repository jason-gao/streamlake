import { Request, Response } from 'express';
import winston from 'winston';
import { DataLakehouseService } from '@/services/storage/DataLakehouseService';
import { DataIngestionService } from '@/services/ingestion/DataIngestionService';

export class AnalyticsController {
  private dataLakehouse: DataLakehouseService;
  private ingestionService: DataIngestionService;
  private logger: winston.Logger;

  constructor() {
    this.dataLakehouse = new DataLakehouseService();
    this.ingestionService = new DataIngestionService();
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ filename: 'logs/api.log' })
      ]
    });
  }

  // 实时统计数据
  async getRealtimeStats(req: Request, res: Response): Promise<void> {
    try {
      const minutes = parseInt(req.query.minutes as string) || 60;
      const stats = await this.dataLakehouse.getRealtimeStats(minutes);

      res.json({
        success: true,
        data: stats,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error getting realtime stats:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 事件分析数据
  async getEventAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const {
        startTime,
        endTime,
        eventType,
        source
      } = req.query;

      if (!startTime || !endTime) {
        res.status(400).json({
          success: false,
          error: 'startTime and endTime are required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const analytics = await this.dataLakehouse.getEventAnalytics(
        new Date(startTime as string),
        new Date(endTime as string),
        eventType as string,
        source as string
      );

      res.json({
        success: true,
        data: analytics,
        count: analytics.length,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error getting event analytics:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 用户行为分析
  async getUserBehavior(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const days = parseInt(req.query.days as string) || 30;

      if (!userId) {
        res.status(400).json({
          success: false,
          error: 'userId is required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const behavior = await this.dataLakehouse.getUserBehaviorSummary(userId, days);

      res.json({
        success: true,
        data: behavior,
        userId,
        days,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error getting user behavior:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 聚合指标数据
  async getAggregatedMetrics(req: Request, res: Response): Promise<void> {
    try {
      const {
        timeWindow,
        startTime,
        endTime,
        eventType
      } = req.query;

      if (!timeWindow || !startTime || !endTime) {
        res.status(400).json({
          success: false,
          error: 'timeWindow, startTime and endTime are required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const metrics = await this.dataLakehouse.getAggregatedMetrics(
        timeWindow as string,
        new Date(startTime as string),
        new Date(endTime as string),
        eventType as string
      );

      res.json({
        success: true,
        data: metrics,
        count: metrics.length,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error getting aggregated metrics:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 数据摄取端点
  async ingestEvent(req: Request, res: Response): Promise<void> {
    try {
      const eventData = req.body;

      // 验证必需字段
      if (!eventData.source || !eventData.eventType || !eventData.data) {
        res.status(400).json({
          success: false,
          error: 'source, eventType and data are required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const streamId = await this.ingestionService.ingestEvent(eventData);

      res.status(201).json({
        success: true,
        streamId,
        message: 'Event ingested successfully',
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error ingesting event:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 批量数据摄取
  async ingestBatchEvents(req: Request, res: Response): Promise<void> {
    try {
      const events = req.body.events;

      if (!Array.isArray(events) || events.length === 0) {
        res.status(400).json({
          success: false,
          error: 'events array is required and cannot be empty',
          timestamp: new Date().toISOString()
        });
        return;
      }

      const results = [];
      for (const eventData of events) {
        try {
          if (eventData.source && eventData.eventType && eventData.data) {
            const streamId = await this.ingestionService.ingestEvent(eventData);
            results.push({ success: true, streamId });
          } else {
            results.push({ success: false, error: 'Invalid event data' });
          }
        } catch (error) {
          results.push({ success: false, error: error.message });
        }
      }

      const successCount = results.filter(r => r.success).length;

      res.json({
        success: true,
        totalEvents: events.length,
        successCount,
        failedCount: events.length - successCount,
        results,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error ingesting batch events:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 系统健康检查
  async healthCheck(req: Request, res: Response): Promise<void> {
    try {
      // 检查Redis连接
      const streamInfo = await this.ingestionService.getStreamInfo();

      // 检查数据库连接 (简化检查)
      const realtimeStats = await this.dataLakehouse.getRealtimeStats(1);

      res.json({
        success: true,
        status: 'healthy',
        services: {
          redis: streamInfo ? 'connected' : 'disconnected',
          database: 'connected',
          processing: 'running'
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Health check failed:', error);
      res.status(503).json({
        success: false,
        status: 'unhealthy',
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }
  }

  // 数据质量报告
  async getDataQualityReport(req: Request, res: Response): Promise<void> {
    try {
      // 这里应该查询数据质量指标表
      // 简化实现，返回模拟数据
      const qualityReport = {
        overall_score: 85,
        checks: [
          {
            table: 'bronze.raw_events',
            metric: 'completeness',
            score: 90,
            status: 'passed'
          },
          {
            table: 'silver.processed_events',
            metric: 'data_freshness',
            score: 95,
            status: 'passed'
          },
          {
            table: 'gold.aggregated_metrics',
            metric: 'accuracy',
            score: 70,
            status: 'warning'
          }
        ],
        last_updated: new Date().toISOString()
      };

      res.json({
        success: true,
        data: qualityReport,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error getting data quality report:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }

  // 数据血缘查询
  async getDataLineage(req: Request, res: Response): Promise<void> {
    try {
      const { tableName } = req.params;

      if (!tableName) {
        res.status(400).json({
          success: false,
          error: 'tableName is required',
          timestamp: new Date().toISOString()
        });
        return;
      }

      // 简化实现，返回模拟数据血缘
      const lineage = {
        table: tableName,
        upstream: [
          {
            table: 'bronze.raw_events',
            transformation: 'data ingestion',
            last_updated: new Date().toISOString()
          }
        ],
        downstream: [
          {
            table: 'gold.aggregated_metrics',
            transformation: 'time window aggregation',
            last_updated: new Date().toISOString()
          }
        ]
      };

      res.json({
        success: true,
        data: lineage,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      this.logger.error('Error getting data lineage:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: new Date().toISOString()
      });
    }
  }
}