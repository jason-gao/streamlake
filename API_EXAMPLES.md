# API 测试示例

以下是一些API测试示例，可以使用curl命令或Postman进行测试：

## 1. 健康检查
```bash
curl -X GET http://localhost:3000/api/v1/health
```

## 2. 数据摄取

### 单个事件摄取
```bash
curl -X POST http://localhost:3000/api/v1/events \
  -H "Content-Type: application/json" \
  -d '{
    "source": "web",
    "eventType": "page_view",
    "userId": "user_123",
    "sessionId": "session_456",
    "data": {
      "page": "/home",
      "duration": 5000,
      "value": 25.5
    },
    "metadata": {
      "ip": "192.168.1.100",
      "userAgent": "Mozilla/5.0...",
      "referer": "https://google.com"
    }
  }'
```

### 批量事件摄取
```bash
curl -X POST http://localhost:3000/api/v1/events/batch \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      {
        "source": "mobile",
        "eventType": "click",
        "userId": "user_456",
        "sessionId": "session_789",
        "data": {
          "button": "signup",
          "page": "/register"
        }
      },
      {
        "source": "web",
        "eventType": "purchase",
        "userId": "user_123",
        "sessionId": "session_456",
        "data": {
          "product": "laptop",
          "value": 999.99,
          "quantity": 1
        }
      }
    ]
  }'
```

## 3. 实时统计

### 获取实时统计数据
```bash
# 最近60分钟的统计
curl -X GET "http://localhost:3000/api/v1/realtime/stats?minutes=60"

# 最近10分钟的统计
curl -X GET "http://localhost:3000/api/v1/realtime/stats?minutes=10"
```

## 4. 事件分析

### 查询事件分析数据
```bash
# 查询指定时间范围的事件
curl -X GET "http://localhost:3000/api/v1/analytics/events?startTime=2024-01-01T00:00:00Z&endTime=2024-01-02T00:00:00Z"

# 按事件类型过滤
curl -X GET "http://localhost:3000/api/v1/analytics/events?startTime=2024-01-01T00:00:00Z&endTime=2024-01-02T00:00:00Z&eventType=page_view"

# 按来源过滤
curl -X GET "http://localhost:3000/api/v1/analytics/events?startTime=2024-01-01T00:00:00Z&endTime=2024-01-02T00:00:00Z&source=mobile"
```

## 5. 用户行为分析

### 获取用户行为汇总
```bash
# 获取指定用户最近30天的行为数据
curl -X GET "http://localhost:3000/api/v1/analytics/users/user_123/behavior?days=30"

# 获取指定用户最近7天的行为数据
curl -X GET "http://localhost:3000/api/v1/analytics/users/user_456/behavior?days=7"
```

## 6. 聚合指标

### 获取聚合指标数据
```bash
# 1分钟窗口聚合数据
curl -X GET "http://localhost:3000/api/v1/analytics/metrics?timeWindow=1m&startTime=2024-01-01T00:00:00Z&endTime=2024-01-01T01:00:00Z"

# 按事件类型过滤的聚合数据
curl -X GET "http://localhost:3000/api/v1/analytics/metrics?timeWindow=1h&startTime=2024-01-01T00:00:00Z&endTime=2024-01-01T12:00:00Z&eventType=purchase"
```

## 7. 数据治理

### 数据质量报告
```bash
curl -X GET http://localhost:3000/api/v1/governance/quality
```

### 数据血缘查询
```bash
curl -X GET http://localhost:3000/api/v1/governance/lineage/silver.processed_events
```

## 响应格式

所有API响应都遵循统一格式：

```json
{
  "success": true,
  "data": {...},
  "message": "optional message",
  "timestamp": "2024-01-01T12:00:00.000Z"
}
```

错误响应格式：

```json
{
  "success": false,
  "error": "Error description",
  "timestamp": "2024-01-01T12:00:00.000Z"
}