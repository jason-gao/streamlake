-- 数据湖仓一体分层存储架构

-- Bronze层：原始数据存储
CREATE SCHEMA IF NOT EXISTS bronze;

-- 原始事件数据表
CREATE TABLE IF NOT EXISTS bronze.raw_events (
    id UUID PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL,
    source VARCHAR(50) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    user_id VARCHAR(100),
    session_id VARCHAR(100),
    data JSONB NOT NULL,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    partition_date DATE GENERATED ALWAYS AS (DATE(timestamp)) STORED
);

-- 为分区和查询优化创建索引
CREATE INDEX IF NOT EXISTS idx_raw_events_timestamp ON bronze.raw_events USING BTREE (timestamp);
CREATE INDEX IF NOT EXISTS idx_raw_events_source ON bronze.raw_events (source);
CREATE INDEX IF NOT EXISTS idx_raw_events_type ON bronze.raw_events (event_type);
CREATE INDEX IF NOT EXISTS idx_raw_events_user ON bronze.raw_events (user_id);
CREATE INDEX IF NOT EXISTS idx_raw_events_partition ON bronze.raw_events (partition_date);
CREATE INDEX IF NOT EXISTS idx_raw_events_data ON bronze.raw_events USING GIN (data);

-- Silver层：清洗和丰富的数据
CREATE SCHEMA IF NOT EXISTS silver;

CREATE TABLE IF NOT EXISTS silver.processed_events (
    id UUID PRIMARY KEY,
    original_event_id UUID NOT NULL REFERENCES bronze.raw_events(id),
    timestamp TIMESTAMPTZ NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL,
    processing_version VARCHAR(20) NOT NULL,
    source VARCHAR(50) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    user_id VARCHAR(100),
    session_id VARCHAR(100),
    data JSONB NOT NULL,
    enriched_data JSONB,
    quality_score INTEGER CHECK (quality_score >= 0 AND quality_score <= 100),
    partition_date DATE GENERATED ALWAYS AS (DATE(timestamp)) STORED,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Silver层索引
CREATE INDEX IF NOT EXISTS idx_processed_events_timestamp ON silver.processed_events (timestamp);
CREATE INDEX IF NOT EXISTS idx_processed_events_type ON silver.processed_events (event_type);
CREATE INDEX IF NOT EXISTS idx_processed_events_user ON silver.processed_events (user_id);
CREATE INDEX IF NOT EXISTS idx_processed_events_quality ON silver.processed_events (quality_score);
CREATE INDEX IF NOT EXISTS idx_processed_events_partition ON silver.processed_events (partition_date);

-- Gold层：聚合和业务指标
CREATE SCHEMA IF NOT EXISTS gold;

-- 聚合指标表
CREATE TABLE IF NOT EXISTS gold.aggregated_metrics (
    id UUID PRIMARY KEY,
    time_window VARCHAR(10) NOT NULL, -- '1m', '5m', '1h', '1d'
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    event_count INTEGER NOT NULL,
    unique_users INTEGER NOT NULL,
    avg_processing_time_ms DECIMAL(10,2),
    error_rate DECIMAL(5,2),
    custom_metrics JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    partition_date DATE GENERATED ALWAYS AS (DATE(window_start)) STORED
);

-- Gold层索引
CREATE INDEX IF NOT EXISTS idx_aggregated_metrics_window ON gold.aggregated_metrics (time_window, window_start);
CREATE INDEX IF NOT EXISTS idx_aggregated_metrics_type ON gold.aggregated_metrics (event_type);
CREATE INDEX IF NOT EXISTS idx_aggregated_metrics_partition ON gold.aggregated_metrics (partition_date);

-- 用户行为分析表
CREATE TABLE IF NOT EXISTS gold.user_behavior_summary (
    user_id VARCHAR(100) NOT NULL,
    date DATE NOT NULL,
    session_count INTEGER DEFAULT 0,
    page_views INTEGER DEFAULT 0,
    clicks INTEGER DEFAULT 0,
    purchases INTEGER DEFAULT 0,
    total_value DECIMAL(10,2) DEFAULT 0,
    avg_session_duration_ms INTEGER DEFAULT 0,
    device_types JSONB, -- 设备类型统计
    last_activity TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, date)
);

-- 数据血缘追踪表
CREATE SCHEMA IF NOT EXISTS governance;

CREATE TABLE IF NOT EXISTS governance.data_lineage (
    id UUID PRIMARY KEY,
    source_table VARCHAR(100) NOT NULL,
    target_table VARCHAR(100) NOT NULL,
    transformation TEXT NOT NULL,
    executed_at TIMESTAMPTZ NOT NULL,
    records_processed INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failed', 'partial')),
    error_message TEXT,
    execution_time_ms INTEGER,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 元数据管理表
CREATE TABLE IF NOT EXISTS governance.table_metadata (
    table_name VARCHAR(100) PRIMARY KEY,
    schema_name VARCHAR(50) NOT NULL,
    schema_version VARCHAR(20) NOT NULL,
    columns JSONB NOT NULL,
    partition_by TEXT[],
    description TEXT,
    owner VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 数据质量监控表
CREATE TABLE IF NOT EXISTS governance.data_quality_metrics (
    id UUID PRIMARY KEY,
    table_name VARCHAR(100) NOT NULL,
    check_type VARCHAR(50) NOT NULL, -- 'completeness', 'uniqueness', 'validity', 'consistency'
    metric_name VARCHAR(100) NOT NULL,
    metric_value DECIMAL(10,4) NOT NULL,
    threshold_value DECIMAL(10,4),
    status VARCHAR(20) NOT NULL CHECK (status IN ('passed', 'failed', 'warning')),
    checked_at TIMESTAMPTZ NOT NULL,
    partition_date DATE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 创建分区表（示例：按月分区）
-- 这里展示如何为原始事件表创建分区
-- CREATE TABLE bronze.raw_events_2024_01 PARTITION OF bronze.raw_events
--     FOR VALUES FROM ('2024-01-01') TO ('2024-02-01');

-- 视图：提供跨层的统一查询接口
CREATE OR REPLACE VIEW analytics.event_analytics AS
SELECT
    pe.id,
    pe.timestamp,
    pe.event_type,
    pe.source,
    pe.user_id,
    pe.session_id,
    pe.data,
    pe.enriched_data,
    pe.quality_score,
    pe.processed_at,
    re.created_at as ingested_at
FROM silver.processed_events pe
JOIN bronze.raw_events re ON pe.original_event_id = re.id;

-- 实时监控视图
CREATE OR REPLACE VIEW monitoring.realtime_stats AS
SELECT
    DATE_TRUNC('minute', timestamp) as minute,
    event_type,
    source,
    COUNT(*) as event_count,
    COUNT(DISTINCT user_id) as unique_users,
    AVG(quality_score) as avg_quality_score
FROM silver.processed_events
WHERE timestamp >= NOW() - INTERVAL '1 hour'
GROUP BY DATE_TRUNC('minute', timestamp), event_type, source
ORDER BY minute DESC;