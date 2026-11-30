export interface User {
  id: number;
  email: string;
  display_name: string;
  avatar_color: string;
  is_admin: boolean;
  created_at: string;
}

export interface Category {
  id: number;
  slug: string;
  name_ja: string;
  name_zh: string;
  icon: string;
  sort_order: number;
  product_count?: number;
}

export interface Sku {
  id: number;
  product_id?: number;
  sku_code: string;
  spec_ja: string;
  spec_zh: string;
  price: number;
  stock: number;
  version?: number;
  low_stock_threshold: number;
  is_active: boolean;
}

export interface Product {
  id: number;
  code: string;
  name_ja: string;
  name_zh: string;
  shop_name: string;
  category: Category | null;
  category_id: number;
  image_key: string;
  image_url: string;
  list_price: number;
  price: number;
  point_reward: number;
  points_rate: number;
  rating: number;
  review_count: number;
  is_featured: boolean;
  is_flash_sale: boolean;
  flash_sale_ends_at: string | null;
  is_active: boolean;
  stock: number;
  sku_count: number;
  skus: Sku[];
  created_at: string;
  description_ja?: string;
  description_zh?: string;
}

export interface HomeData {
  categories: Category[];
  featured: Product[];
  flash_sale: Product[];
  ranking: Product[];
  new_arrivals: Product[];
  hero: Product | null;
  flash_sale_ends_at: string | null;
  store_stats: {
    products: number;
    skus: number;
    orders: number;
    total_stock: number;
  };
  notice: string;
}

export interface ProductsResponse {
  items: Product[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  query: string;
}

export interface CartProductBrief {
  id: number;
  code: string;
  name_ja: string;
  name_zh: string;
  shop_name: string;
  image_url: string;
  image_key: string;
  rating: number;
}

export interface CartItem {
  id: number;
  quantity: number;
  line_total: number;
  in_stock: boolean;
  stock: number;
  sku: Sku;
  product: CartProductBrief;
}

export interface Cart {
  items: CartItem[];
  subtotal: number;
  shipping_fee: number;
  total: number;
  points: number;
  item_count: number;
  stock_ok: boolean;
}

export interface OrderItem {
  id: number;
  sku_id: number | null;
  product_name: string;
  sku_label: string;
  image_key: string;
  image_url: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface Order {
  id: number;
  order_no: string;
  user_id: number;
  user_name: string | null;
  status: 'success' | 'failed';
  subtotal: number;
  shipping_fee: number;
  total: number;
  quantity: number;
  idempotency_key: string | null;
  failure_reason: string | null;
  source: string;
  strategy: string;
  created_at: string;
  items: OrderItem[];
}

export interface OrdersResponse {
  items: Order[];
  summary: { success: number; failed: number; total: number };
}

export interface PurchaseResponse {
  success: boolean;
  replay: boolean;
  failure_reason: string | null;
  order: Order | null;
  message: string;
}

export interface MonitorSample {
  id: number;
  monitor_id: number;
  stock: number;
  price: number;
  restock_detected: boolean;
  action: string;
  note: string | null;
  created_at: string;
}

export interface Monitor {
  id: number;
  name: string;
  user_id: number;
  user_name: string | null;
  product_id: number;
  sku_id: number;
  product_name: string;
  product_name_zh: string;
  product_code: string;
  image_url: string;
  sku_code: string;
  sku_label: string;
  sku_label_zh: string;
  current_stock: number;
  current_price: number;
  target_quantity: number;
  stock_threshold: number;
  max_purchase_quantity: number;
  interval_seconds: number;
  max_checks: number | null;
  max_runtime_seconds: number | null;
  strategy: string;
  status: 'idle' | 'running' | 'completed' | 'stopped' | 'failed';
  checks_count: number;
  purchased_quantity: number;
  restock_events: number;
  last_stock: number | null;
  last_price: number | null;
  last_checked_at: string | null;
  started_at: string | null;
  stopped_at: string | null;
  stop_reason: string | null;
  created_at: string;
  recent_samples?: MonitorSample[];
}

export interface RaceAttempt {
  id?: number | string;
  bot_id: string;
  user_id: number;
  user_name: string;
  status: 'success' | 'failed';
  quantity: number;
  order_no: string | null;
  failure_reason: string | null;
  latency_ms: number;
  queue_wait_ms: number;
  resulting_stock: number | null;
  created_at: string;
}

export type RaceStrategy = 'none' | 'atomic' | 'optimistic' | 'pessimistic' | 'queue';
export type RaceMode = 'sequential' | 'concurrent' | 'multi_user';

export interface RaceRun {
  id: number;
  run_no: string;
  product_id: number;
  sku_id: number;
  product_name: string;
  sku_label: string;
  initial_stock: number;
  bot_count: number;
  quantity_per_bot: number;
  requested_total: number;
  strategy: RaceStrategy;
  mode: RaceMode;
  status: string;
  success_count: number;
  failure_count: number;
  sold_quantity: number;
  oversold: boolean;
  final_stock: number;
  consistency_ok: boolean;
  duration_ms: number;
  created_at: string;
  finished_at: string | null;
  attempts?: RaceAttempt[];
}

export interface RaceStrategyInfo {
  id: RaceStrategy;
  name: string;
  safe: boolean;
  description: string;
}

export interface RaceModeInfo {
  id: RaceMode;
  name: string;
  description: string;
}

export interface RaceMeta {
  strategies: RaceStrategyInfo[];
  modes: RaceModeInfo[];
}

export interface RaceHistory {
  items: RaceRun[];
  runtime: { active_race_bots: number };
}

export interface ExperimentDefinition {
  code: 'A' | 'B' | 'C' | 'D';
  title: string;
  subtitle: string;
  description: string;
  duration_hint: string;
  checks: string[];
}

export interface ExperimentRun {
  id: number;
  experiment_code: string;
  title: string;
  status: string;
  summary: string;
  result: Record<string, unknown>;
  started_at: string;
  finished_at: string | null;
}

export interface ExperimentsResponse {
  items: ExperimentDefinition[];
  recent: ExperimentRun[];
  titles: Record<string, string>;
}

export interface SystemEvent {
  id: number | string;
  event_type: string;
  category: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  source: string;
  payload: Record<string, unknown>;
  created_at: string;
  received_at?: number;
}

export interface Metrics {
  product_count: number;
  user_count: number;
  sku_count: number;
  total_stock: number;
  low_stock_count: number;
  running_monitors: number;
  success_orders: number;
  failed_orders: number;
  failed_order_rows: number;
  failed_race_attempts: number;
  race_success_orders: number;
  total_orders: number;
  active_race_bots: number;
  ws_connections: number;
  current_concurrency: number;
  negative_stock_skus: number;
  last_updated: string;
}

export interface LowStockItem {
  sku_id: number;
  sku_code: string;
  sku_label: string;
  product_id: number;
  product_name: string;
  image_key: string;
  image_url: string;
  stock: number;
  threshold: number;
}

export interface DashboardSnapshot {
  metrics: Metrics;
  recent_events: SystemEvent[];
  recent_orders: Order[];
  low_stock: LowStockItem[];
  events?: SystemEvent[];
  server_time?: string;
  ws_connections?: number;
}

export interface InventoryHistoryRow {
  id: number;
  sku_id: number;
  sku_code: string;
  sku_label: string;
  product_name: string;
  product_id: number | null;
  change: number;
  before_stock: number;
  after_stock: number;
  reason: string;
  strategy: string;
  reference: string | null;
  created_at: string;
}

export interface StockAdjustResponse {
  result: {
    sku_id: number;
    sku_code: string;
    product_id: number;
    before_stock: number;
    after_stock: number;
    change: number;
    reason: string;
  };
  sku: Sku;
}

export interface AdminProductCreatePayload {
  code?: string;
  name_ja: string;
  name_zh: string;
  description_ja: string;
  description_zh: string;
  category_id: number;
  shop_name: string;
  image_key: string;
  list_price: number;
  points_rate: number;
  is_featured: boolean;
  is_flash_sale: boolean;
  skus: Array<{
    sku_code?: string;
    spec_ja: string;
    spec_zh: string;
    price: number;
    stock: number;
    low_stock_threshold: number;
  }>;
}
