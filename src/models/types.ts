export interface RawDataEvent {
  id: string;
  timestamp: Date;
  source: string;
  eventType: string;
  userId?: string;
  sessionId?: string;
  data: Record<string, any>;
  metadata?: {
    ip?: string;
    userAgent?: string;
    referer?: string;
  };
}

export interface ProcessedDataEvent extends RawDataEvent {
  processedAt: Date;
  processingVersion: string;
  enrichedData?: Record<string, any>;
  qualityScore?: number;
}

export interface AggregatedMetrics {
  id: string;
  timeWindow: string; // '1m', '5m', '1h', '1d'
  windowStart: Date;
  windowEnd: Date;
  eventType: string;
  metrics: {
    count: number;
    uniqueUsers: number;
    avgProcessingTime: number;
    errorRate: number;
    customMetrics?: Record<string, number>;
  };
  createdAt: Date;
}

export interface DataLineage {
  id: string;
  sourceTable: string;
  targetTable: string;
  transformation: string;
  executedAt: Date;
  recordsProcessed: number;
  status: 'success' | 'failed' | 'partial';
}

export interface MetadataSchema {
  tableName: string;
  schemaVersion: string;
  columns: Array<{
    name: string;
    type: string;
    nullable: boolean;
    description?: string;
  }>;
  partitionBy?: string[];
  createdAt: Date;
  updatedAt: Date;
}