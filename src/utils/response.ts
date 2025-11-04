import { Request, Response, NextFunction } from 'express';

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  timestamp: string;
  requestId?: string;
}

export function createResponse<T>(
  success: boolean,
  data?: T,
  error?: string,
  message?: string
): ApiResponse<T> {
  return {
    success,
    data,
    error,
    message,
    timestamp: new Date().toISOString()
  };
}

export function successResponse<T>(data: T, message?: string): ApiResponse<T> {
  return createResponse(true, data, undefined, message);
}

export function errorResponse(error: string, message?: string): ApiResponse {
  return createResponse(false, undefined, error, message);
}