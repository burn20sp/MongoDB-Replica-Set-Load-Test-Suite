import { ObjectId } from 'mongodb';
import { User, Order, Product, Event } from './types';

// Simples PRNG para não depender de lib externa
const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = <T>(arr: T[]): T => arr[rand(0, arr.length - 1)];
const uid = () => new ObjectId();

const CITIES = ['São Paulo', 'Rio de Janeiro', 'Curitiba', 'Porto Alegre', 'Belo Horizonte', 'Fortaleza', 'Salvador', 'Recife', 'Manaus', 'Belém'];
const STATES = ['SP', 'RJ', 'PR', 'RS', 'MG', 'CE', 'BA', 'PE', 'AM', 'PA'];
const CATEGORIES = ['eletronicos', 'vestuario', 'alimentos', 'beleza', 'esportes', 'livros', 'casa', 'games', 'saude', 'automotivo'];
const TAGS = ['vip', 'regular', 'novo', 'ativo', 'inativo', 'premium', 'trial', 'parceiro'];
const EVENT_TYPES = ['login', 'logout', 'purchase', 'view', 'search', 'cart_add', 'cart_remove', 'checkout', 'payment', 'review'];
const PAYMENT_METHODS: User['address']['country'][] = [];

let _emailCounter = 0;

export function makeUser(): Omit<User, '_id'> {
  const i = _emailCounter++;
  const statusArr: User['status'][] = ['active', 'active', 'active', 'inactive', 'suspended'];
  const cityIdx = rand(0, CITIES.length - 1);
  return {
    email: `user_${i}_${Date.now()}@loadtest.dev`,
    name: `User ${i}`,
    age: rand(18, 80),
    status: pick(statusArr),
    balance: parseFloat((Math.random() * 50000).toFixed(2)),
    address: {
      street: `Rua Test ${rand(1, 9999)}`,
      city: CITIES[cityIdx],
      state: STATES[cityIdx],
      zip: `${rand(10000, 99999)}-${rand(100, 999)}`,
      country: 'BR',
    },
    tags: Array.from({ length: rand(1, 4) }, () => pick(TAGS)),
    metadata: {
      source: pick(['organic', 'paid', 'referral', 'social']),
      browser: pick(['chrome', 'firefox', 'safari', 'edge']),
      os: pick(['windows', 'macos', 'linux', 'android', 'ios']),
      version: `${rand(1, 5)}.${rand(0, 9)}.${rand(0, 9)}`,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export function makeProduct(): Omit<Product, '_id'> {
  const cat = pick(CATEGORIES);
  return {
    sku: `SKU-${cat.toUpperCase()}-${Date.now()}-${rand(1000, 9999)}`,
    name: `Produto ${cat} ${rand(1, 9999)}`,
    description: `Descrição detalhada do produto na categoria ${cat}. Lorem ipsum dolor sit amet consectetur adipiscing.`,
    category: cat,
    price: parseFloat((Math.random() * 5000 + 10).toFixed(2)),
    stock: rand(0, 10000),
    attributes: {
      weight: rand(100, 5000),
      dimensions: `${rand(5, 100)}x${rand(5, 100)}x${rand(5, 100)}`,
      color: pick(['preto', 'branco', 'vermelho', 'azul', 'verde', 'amarelo']),
      material: pick(['plastico', 'metal', 'madeira', 'tecido', 'couro']),
      warranty: `${rand(1, 36)} meses`,
    },
    images: Array.from({ length: rand(1, 5) }, (_, i) => `https://cdn.example.com/${cat}/${i}.jpg`),
    active: Math.random() > 0.1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export function makeOrder(userId: ObjectId, productIds: ObjectId[]): Omit<Order, '_id'> {
  const statusArr: Order['status'][] = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
  const methods: Order['paymentMethod'][] = ['credit_card', 'pix', 'boleto', 'crypto'];
  const itemCount = rand(1, 6);
  const items = Array.from({ length: itemCount }, () => {
    const qty = rand(1, 5);
    const unitPrice = parseFloat((Math.random() * 1000 + 5).toFixed(2));
    return {
      productId: pick(productIds),
      sku: `SKU-${rand(10000, 99999)}`,
      name: `Produto ${rand(1, 999)}`,
      qty,
      unitPrice,
      subtotal: parseFloat((qty * unitPrice).toFixed(2)),
    };
  });
  const total = items.reduce((s, i) => s + i.subtotal, 0);
  const discount = parseFloat((total * (Math.random() * 0.2)).toFixed(2));
  const cityIdx = rand(0, CITIES.length - 1);
  return {
    userId,
    status: pick(statusArr),
    items,
    total: parseFloat((total - discount).toFixed(2)),
    discount,
    shippingAddress: {
      street: `Av. Entrega ${rand(1, 999)}`,
      city: CITIES[cityIdx],
      state: STATES[cityIdx],
      zip: `${rand(10000, 99999)}-${rand(100, 999)}`,
    },
    paymentMethod: pick(methods),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export function makeEvent(userId: ObjectId): Omit<Event, '_id'> {
  return {
    userId,
    type: pick(EVENT_TYPES),
    payload: {
      page: `/page/${rand(1, 100)}`,
      duration: rand(100, 30000),
      referrer: pick(['google', 'direct', 'email', 'social', null as unknown as string]),
      extra: { a: rand(1, 100), b: Math.random() > 0.5 },
    },
    ip: `${rand(1, 254)}.${rand(1, 254)}.${rand(1, 254)}.${rand(1, 254)}`,
    userAgent: pick([
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      'Mozilla/5.0 (Linux; Android 13)',
    ]),
    timestamp: new Date(),
  };
}
