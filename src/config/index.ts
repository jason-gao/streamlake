export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
}

export interface ServerConfig {
  port: number;
  env: string;
}

export interface ElasticsearchConfig {
  node: string;
  auth?: {
    username: string;
    password: string;
  };
}

export interface AppConfig {
  server: ServerConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  elasticsearch: ElasticsearchConfig;
}

const config: AppConfig = {
  server: {
    port: parseInt(process.env.PORT || '3000'),
    env: process.env.NODE_ENV || 'development'
  },
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'lakehouse_demo',
    username: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'password'
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD
  },
  elasticsearch: {
    node: process.env.ES_NODE || 'http://localhost:9200',
    auth: process.env.ES_USERNAME ? {
      username: process.env.ES_USERNAME,
      password: process.env.ES_PASSWORD || ''
    } : undefined
  }
};

export default config;