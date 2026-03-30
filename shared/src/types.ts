import { ObjectId } from 'mongodb';

export interface User {
  _id?: ObjectId;
  email: string;
  name: string;
  age: number;
  status: 'active' | 'inactive' | 'suspended';
  balance: number;
  address: {
    street: string;
    city: string;
    state: string;
    zip: string;
    country: string;
  };
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface Order {
  _id?: ObjectId;
  userId: ObjectId;
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  items: OrderItem[];
  total: number;
  discount: number;
  shippingAddress: {
    street: string;
    city: string;
    state: string;
    zip: string;
  };
  paymentMethod: 'credit_card' | 'pix' | 'boleto' | 'crypto';
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderItem {
  productId: ObjectId;
  sku: string;
  name: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
}

export interface Product {
  _id?: ObjectId;
  sku: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  attributes: Record<string, unknown>;
  images: string[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Event {
  _id?: ObjectId;
  userId: ObjectId;
  type: string;
  payload: Record<string, unknown>;
  ip: string;
  userAgent: string;
  timestamp: Date;
}

// ─── Métricas ────────────────────────────────────────────────────────────────

export interface OperationMetric {
  operation: 'insert' | 'read' | 'update' | 'delete';
  collection: string;
  durationMs: number;
  success: boolean;
  error?: string;
  timestamp: Date;
}

export interface AggregatedMetrics {
  totalOps: number;
  successOps: number;
  failedOps: number;
  avgDurationMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  opsPerSecond: number;
  byOperation: Record<string, { count: number; avgMs: number; errors: number }>;
  byCollection: Record<string, number>;
  startedAt: string;
  updatedAt: string;
}
