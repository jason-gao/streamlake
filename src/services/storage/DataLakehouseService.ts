import { Pool, PoolClient } from 'pg';
import winston from 'winston';
import config from '@/config';
import { RawDataEvent, ProcessedDataEvent, AggregatedMetrics, DataLineage } from '@/models/types';

export class DataLakehouseService {
  private pool: Pool;
  private logger: winston.Logger;

  constructor() {
    this.pool = new Pool({
      host: config.database.host,
      port: config.database.port,
      database: config.database.database,
      user: config.database.username,
      password: config.database.password,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ filename: 'logs/storage.log' })
      ]
    });
  }

  async disconnect(): Promise<void> {
    await this.pool.end();
  }

  // Bronze层：存储原始数据
  async storeBronzeEvent(event: RawDataEvent): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO bronze.raw_events
         (id, timestamp, source, event_type, user_id, session_id, data, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          event.id,
          event.timestamp,
          event.source,
          event.eventType,
          event.userId,
          event.sessionId,
          JSON.stringify(event.data),
          JSON.stringify(event.metadata || {})
        ]
      );

      this.logger.info('Bronze event stored', { eventId: event.id });
    } catch (error) {
      this.logger.error('Failed to store bronze event:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  // Silver层：存储处理后的数据
  async storeSilverEvent(event: ProcessedDataEvent): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO silver.processed_events
         (id, original_event_id, timestamp, processed_at, processing_version,
          source, event_type, user_id, session_id, data, enriched_data, quality_score)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          event.id,
          event.id, // 假设使用相同ID，实际应该有原始事件ID
          event.timestamp,
          event.processedAt,
          event.processingVersion,
          event.source,
          event.eventType,
          event.userId,
          event.sessionId,
          JSON.stringify(event.data),
          JSON.stringify(event.enrichedData || {}),
          event.qualityScore
        ]
      );

      this.logger.info('Silver event stored', { eventId: event.id });
    } catch (error) {
      this.logger.error('Failed to store silver event:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  // Gold层：存储聚合指标
  async storeGoldMetrics(metrics: AggregatedMetrics): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO gold.aggregated_metrics
         (id, time_window, window_start, window_end, event_type,
          event_count, unique_users, avg_processing_time_ms, error_rate, custom_metrics)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          metrics.id,
          metrics.timeWindow,
          metrics.windowStart,
          metrics.windowEnd,
          metrics.eventType,
          metrics.metrics.count,
          metrics.metrics.uniqueUsers,
          metrics.metrics.avgProcessingTime,
          metrics.metrics.errorRate,
          JSON.stringify(metrics.metrics.customMetrics || {})
        ]
      );

      this.logger.info('Gold metrics stored', { metricsId: metrics.id });
    } catch (error) {
      this.logger.error('Failed to store gold metrics:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  // 更新用户行为汇总
  async updateUserBehaviorSummary(userId: string, date: Date, eventType: string, value?: number): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(`
        INSERT INTO gold.user_behavior_summary
        (user_id, date, ${eventType === 'page_view' ? 'page_views' :
                         eventType === 'click' ? 'clicks' :
                         eventType === 'purchase' ? 'purchases, total_value' : 'session_count'})
        VALUES ($1, $2, ${eventType === 'purchase' ? '$3, $4' : '$3'})
        ON CONFLICT (user_id, date) DO UPDATE SET
        ${eventType === 'page_view' ? 'page_views = gold.user_behavior_summary.page_views + 1' :
          eventType === 'click' ? 'clicks = gold.user_behavior_summary.clicks + 1' :
          eventType === 'purchase' ? 'purchases = gold.user_behavior_summary.purchases + 1, total_value = gold.user_behavior_summary.total_value + EXCLUDED.total_value' :
          'session_count = gold.user_behavior_summary.session_count + 1'},
        last_activity = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      `, eventType === 'purchase' ? [userId, date, 1, value || 0] : [userId, date, 1]);

      this.logger.debug('User behavior summary updated', { userId, eventType });
    } catch (error) {
      this.logger.error('Failed to update user behavior summary:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  // 记录数据血缘
  async recordDataLineage(lineage: DataLineage): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO governance.data_lineage
         (id, source_table, target_table, transformation, executed_at,
          records_processed, status, execution_time_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          lineage.id,
          lineage.sourceTable,
          lineage.targetTable,
          lineage.transformation,
          lineage.executedAt,
          lineage.recordsProcessed,
          lineage.status,
          0 // 执行时间，实际计算
        ]
      );

      this.logger.info('Data lineage recorded', { lineageId: lineage.id });
    } catch (error) {
      this.logger.error('Failed to record data lineage:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  // 查询方法
  async getRealtimeStats(minutes: number = 60): Promise<any[]> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        `SELECT * FROM monitoring.realtime_stats
         WHERE minute >= NOW() - INTERVAL '${minutes} minutes'
         ORDER BY minute DESC`,
      );
      return result.rows;
    } catch (error) {
      this.logger.error('Failed to get realtime stats:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  async getEventAnalytics(
    startTime: Date,
    endTime: Date,
    eventType?: string,
    source?: string
  ): Promise<any[]> {
    const client = await this.pool.connect();
    try {
      let query = `
        SELECT * FROM analytics.event_analytics
        WHERE timestamp BETWEEN $1 AND $2
      `;
      const params: any[] = [startTime, endTime];

      if (eventType) {
        query += ' AND event_type = $3';
        params.push(eventType);
      }

      if (source) {
        query += ` AND source = $${params.length + 1}`;
        params.push(source);
      }

      query += ' ORDER BY timestamp DESC LIMIT 1000';

      const result = await client.query(query, params);
      return result.rows;
    } catch (error) {
      this.logger.error('Failed to get event analytics:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  async getUserBehaviorSummary(userId: string, days: number = 30): Promise<any[]> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        `SELECT * FROM gold.user_behavior_summary
         WHERE user_id = $1 AND date >= CURRENT_DATE - INTERVAL '${days} days'
         ORDER BY date DESC`,
        [userId]
      );
      return result.rows;
    } catch (error) {
      this.logger.error('Failed to get user behavior summary:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  async getAggregatedMetrics(
    timeWindow: string,
    startTime: Date,
    endTime: Date,
    eventType?: string
  ): Promise<any[]> {
    const client = await this.pool.connect();
    try {
      let query = `
        SELECT * FROM gold.aggregated_metrics
        WHERE time_window = $1 AND window_start BETWEEN $2 AND $3
      `;
      const params: any[] = [timeWindow, startTime, endTime];

      if (eventType) {
        query += ' AND event_type = $4';
        params.push(eventType);
      }

      query += ' ORDER BY window_start DESC';

      const result = await client.query(query, params);
      return result.rows;
    } catch (error) {
      this.logger.error('Failed to get aggregated metrics:', error);
      throw error;
    } finally {
      client.release();
    }
  }

  // 数据质量检查
  async performDataQualityCheck(tableName: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      const completenessCheck = await client.query(`
        SELECT
          COUNT(*) as total_records,
          COUNT(user_id) as records_with_user_id,
          ROUND((COUNT(user_id)::DECIMAL / COUNT(*)) * 100, 2) as completeness_pct
        FROM ${tableName}
        WHERE DATE(timestamp) = CURRENT_DATE
      `);

      const completeness = completenessCheck.rows[0];
      const qualityStatus = completeness.completeness_pct >= 80 ? 'passed' : 'failed';

      await client.query(
        `INSERT INTO governance.data_quality_metrics
         (id, table_name, check_type, metric_name, metric_value, threshold_value, status, checked_at, partition_date)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_DATE)`,
        [tableName, 'completeness', 'user_id_completeness', completeness.completeness_pct, 80, qualityStatus]
      );

      this.logger.info('Data quality check performed', {
        tableName,
        completeness: completeness.completeness_pct,
        status: qualityStatus
      });
    } catch (error) {
      this.logger.error('Failed to perform data quality check:', error);
      throw error;
    } finally {
      client.release();
    }
  }
}