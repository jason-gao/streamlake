#!/bin/bash

# 实时数据湖仓一体架构 Demo 启动脚本

set -e

echo "🚀 启动实时数据湖仓一体架构 Demo"
echo "=================================="

# 检查Docker是否运行
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker未运行，请先启动Docker"
    exit 1
fi

# 检查Docker Compose是否安装
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose未安装"
    exit 1
fi

# 创建必要的目录
echo "📁 创建必要的目录..."
mkdir -p logs
mkdir -p data/postgres
mkdir -p data/redis
mkdir -p data/elasticsearch

# 复制环境变量文件
if [ ! -f .env ]; then
    echo "📋 复制环境变量文件..."
    cp .env.example .env
    echo "✅ 请检查并修改 .env 文件中的配置"
fi

# 构建和启动服务
echo "🔨 构建和启动服务..."
docker-compose up -d --build

# 等待服务启动
echo "⏳ 等待服务启动..."
sleep 30

# 检查服务状态
echo "🔍 检查服务状态..."
docker-compose ps

# 健康检查
echo "🏥 执行健康检查..."
max_attempts=10
attempt=1

while [ $attempt -le $max_attempts ]; do
    if curl -f http://localhost:3000/api/v1/health > /dev/null 2>&1; then
        echo "✅ 应用服务健康检查通过"
        break
    else
        echo "⏳ 等待应用服务启动... (尝试 $attempt/$max_attempts)"
        sleep 10
        ((attempt++))
    fi
done

if [ $attempt -gt $max_attempts ]; then
    echo "❌ 应用服务启动失败"
    docker-compose logs dataapi
    exit 1
fi

echo ""
echo "🎉 实时数据湖仓一体架构 Demo 启动成功！"
echo "=================================="
echo ""
echo "📊 服务访问地址："
echo "• 主应用: http://localhost:3000"
echo "• API文档: http://localhost:3000/"
echo "• 健康检查: http://localhost:3000/api/v1/health"
echo "• Kibana: http://localhost:5601"
echo "• pgAdmin: http://localhost:8080"
echo "• Redis Insight: http://localhost:8001"
echo ""
echo "🔧 管理工具："
echo "• PostgreSQL (localhost:5432) - 用户名/密码: postgres/postgres123"
echo "• Redis (localhost:6379)"
echo "• Elasticsearch (localhost:9200)"
echo ""
echo "📝 日志查看："
echo "• 应用日志: docker-compose logs -f dataapi"
echo "• 所有服务: docker-compose logs -f"
echo ""
echo "🛑 停止服务: docker-compose down"
echo "🗑️  清理数据: docker-compose down -v"