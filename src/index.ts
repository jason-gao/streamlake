import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import winston from 'winston';
import dotenv from 'dotenv';
import config from '@/config';
import apiRoutes from '@/routes/api';
import { DataIngestionService } from '@/services/ingestion/DataIngestionService';
import { StreamProcessingService } from '@/services/processing/StreamProcessingService';

// 加载环境变量
dotenv.config();

const app = express();
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/app.log' })
  ]
});

// 中间件配置
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 请求日志中间件
app.use((req, res, next) => {
  const startTime = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.info('HTTP Request', {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });
  });
  next();
});

// API路由
app.use('/api/v1', apiRoutes);

// 根路径
app.get('/', (req, res) => {
  res.json({
    name: 'Realtime Data Lakehouse Demo',
    version: '1.0.0',
    description: '基于TypeScript/Node.js的实时数据湖仓一体架构Demo',
    architecture: {
      ingestion: 'Redis Streams (模拟Kafka)',
      processing: 'Node.js Stream Processing (模拟Flink)',
      storage: 'PostgreSQL分层存储 (模拟Hudi/Iceberg)',
      query: 'RESTful API (模拟ClickHouse/Doris)',
      orchestration: 'Node-cron (模拟Airflow)',
      governance: '元数据API (模拟Atlas/DataHub)'
    },
    endpoints: {
      health: '/api/v1/health',
      ingest: '/api/v1/events',
      realtime: '/api/v1/realtime/stats',
      analytics: '/api/v1/analytics/events',
      governance: '/api/v1/governance/quality'
    },
    timestamp: new Date().toISOString()
  });
});

// 404处理
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found',
    timestamp: new Date().toISOString()
  });
});

// 全局错误处理
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    timestamp: new Date().toISOString()
  });
});

// 启动函数
async function startServer(): Promise<void> {
  try {
    // 初始化服务
    logger.info('Initializing services...');

    const ingestionService = new DataIngestionService();
    await ingestionService.connect();

    const processingService = new StreamProcessingService();
    await processingService.connect();

    // 启动实时数据处理
    logger.info('Starting stream processing...');
    processingService.startProcessing().catch(err => {
      logger.error('Stream processing error:', err);
    });

    // 启动模拟数据生成 (开发环境)
    if (config.server.env === 'development') {
      logger.info('Starting mock data generation...');
      ingestionService.startMockDataGeneration(10000); // 每10秒生成一批数据
    }

    // 启动HTTP服务器
    const server = app.listen(config.server.port, () => {
      logger.info(`🚀 Data Lakehouse Demo Server running on port ${config.server.port}`);
      logger.info(`📊 Environment: ${config.server.env}`);
      logger.info(`🏗️  Architecture: Cloud-Native Real-time Data Lakehouse`);
      logger.info(`📡 Health Check: http://localhost:${config.server.port}/api/v1/health`);
      logger.info(`📖 API Documentation: http://localhost:${config.server.port}/`);
    });

    // 优雅关闭
    const gracefulShutdown = async (signal: string) => {
      logger.info(`Received ${signal}, starting graceful shutdown...`);

      server.close(async () => {
        try {
          await ingestionService.disconnect();
          await processingService.disconnect();
          logger.info('Graceful shutdown completed');
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown:', error);
          process.exit(1);
        }
      });
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

// 启动应用
if (require.main === module) {
  startServer();
}

export default app;