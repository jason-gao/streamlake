import express from 'express';
import { Router } from 'express';
import { AnalyticsController } from '@/controllers/AnalyticsController';

const router = Router();
const analyticsController = new AnalyticsController();

// 数据摄取端点
router.post('/events', (req, res) => analyticsController.ingestEvent(req, res));
router.post('/events/batch', (req, res) => analyticsController.ingestBatchEvents(req, res));

// 实时分析端点
router.get('/realtime/stats', (req, res) => analyticsController.getRealtimeStats(req, res));

// 事件分析端点
router.get('/analytics/events', (req, res) => analyticsController.getEventAnalytics(req, res));

// 用户行为分析端点
router.get('/analytics/users/:userId/behavior', (req, res) => analyticsController.getUserBehavior(req, res));

// 聚合指标端点
router.get('/analytics/metrics', (req, res) => analyticsController.getAggregatedMetrics(req, res));

// 数据治理端点
router.get('/governance/quality', (req, res) => analyticsController.getDataQualityReport(req, res));
router.get('/governance/lineage/:tableName', (req, res) => analyticsController.getDataLineage(req, res));

// 系统监控端点
router.get('/health', (req, res) => analyticsController.healthCheck(req, res));

export default router;