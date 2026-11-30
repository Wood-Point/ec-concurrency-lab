import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Skeleton,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import {
  AppstoreOutlined,
  ApiOutlined,
  BarsOutlined,
  DatabaseOutlined,
  EditOutlined,
  ExperimentOutlined,
  InboxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  ShoppingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { api, errorText } from '../lib/api';
import { ART_OPTIONS } from '../lib/constants';
import {
  categoryLabels,
  dateTime,
  monitorStatusLabels,
  number,
  shortTime,
  sourceLabels,
  strategyLabels,
  yen,
} from '../lib/format';
import type {
  InventoryHistoryRow,
  Monitor,
  Order,
  Product,
  RaceHistory,
  RaceRun,
  Sku,
  SystemEvent,
  User,
} from '../lib/types';

interface AdminData {
  products: Product[];
  categories: Array<{ id: number; slug: string; name_ja: string; name_zh: string; icon: string }>;
  users: User[];
  orders: Order[];
  inventory: InventoryHistoryRow[];
  events: SystemEvent[];
  monitors: Monitor[];
  races: RaceRun[];
}

export default function AdminPage() {
  const { message, modal } = App.useApp();
  const [data, setData] = useState<AdminData>({
    products: [],
    categories: [],
    users: [],
    orders: [],
    inventory: [],
    events: [],
    monitors: [],
    races: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('products');
  const [editForm] = Form.useForm();
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [addSkuProduct, setAddSkuProduct] = useState<Product | null>(null);
  const [skuForm] = Form.useForm();
  const [savingSku, setSavingSku] = useState(false);
  const [createForm] = Form.useForm();
  const [creating, setCreating] = useState(false);

  const loadAdmin = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [
        productsResponse,
        categoriesResponse,
        usersResponse,
        ordersResponse,
        inventoryResponse,
        eventsResponse,
        monitorsResponse,
        racesResponse,
      ] = await Promise.all([
        api.get<{ items: Product[] }>('/admin/products'),
        api.get<{ items: AdminData['categories'] }>('/admin/categories'),
        api.get<{ items: User[] }>('/admin/users'),
        api.get<{ items: Order[] }>('/admin/orders?limit=200'),
        api.get<{ items: InventoryHistoryRow[] }>('/admin/inventory-history?limit=150'),
        api.get<{ items: SystemEvent[] }>('/admin/events?limit=150'),
        api.get<{ items: Monitor[] }>('/monitors'),
        api.get<RaceHistory>('/race/runs?limit=10'),
      ]);
      setData({
        products: productsResponse.items,
        categories: categoriesResponse.items,
        users: usersResponse.items,
        orders: ordersResponse.items,
        inventory: inventoryResponse.items,
        events: eventsResponse.items,
        monitors: monitorsResponse.items,
        races: racesResponse.items,
      });
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (editingProduct) {
      editForm.setFieldsValue({
        name_ja: editingProduct.name_ja,
        name_zh: editingProduct.name_zh,
        shop_name: editingProduct.shop_name,
        list_price: editingProduct.list_price,
        image_key: editingProduct.image_key,
        points_rate: editingProduct.points_rate,
        is_featured: editingProduct.is_featured,
        is_flash_sale: editingProduct.is_flash_sale,
        is_active: editingProduct.is_active,
        description_ja: editingProduct.description_ja,
        description_zh: editingProduct.description_zh,
      });
    }
  }, [editingProduct, editForm]);

  const saveProduct = async () => {
    if (!editingProduct) return;
    const values = await editForm.validateFields();
    setSavingProduct(true);
    try {
      await api.patch(`/admin/products/${editingProduct.id}`, values);
      message.success('商品信息已更新');
      setEditingProduct(null);
      await loadAdmin(true);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setSavingProduct(false);
    }
  };

  const saveSku = async () => {
    if (!addSkuProduct) return;
    const values = await skuForm.validateFields();
    setSavingSku(true);
    try {
      await api.post(`/admin/products/${addSkuProduct.id}/skus`, values);
      message.success('SKU 数据已添加');
      setAddSkuProduct(null);
      skuForm.resetFields();
      await loadAdmin(true);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setSavingSku(false);
    }
  };

  const createProduct = async () => {
    const values = await createForm.validateFields();
    setCreating(true);
    try {
      const payload = {
        code: values.code || undefined,
        name_ja: values.name_ja,
        name_zh: values.name_zh,
        description_ja: values.description_ja || '',
        description_zh: values.description_zh || '',
        category_id: values.category_id,
        shop_name: values.shop_name,
        image_key: values.image_key,
        list_price: values.list_price,
        points_rate: values.points_rate,
        is_featured: values.is_featured ?? false,
        is_flash_sale: values.is_flash_sale ?? false,
        skus: [
          {
            sku_code: values.sku_code || undefined,
            spec_ja: values.spec_ja,
            spec_zh: values.spec_zh || '标准款',
            price: values.sku_price,
            stock: values.stock,
            low_stock_threshold: values.low_stock_threshold,
          },
        ],
      };
      await api.post('/admin/products', payload);
      message.success('模拟商品已创建');
      createForm.resetFields();
      createForm.setFieldsValue({
        shop_name: 'サクラマート公式ショップ',
        image_key: 'default',
        points_rate: 1,
        is_featured: false,
        is_flash_sale: false,
        is_active: true,
        stock: 10,
        low_stock_threshold: 5,
      });
      setActiveTab('products');
      await loadAdmin(true);
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setCreating(false);
    }
  };

  const categoryOptions = useMemo(
    () =>
      data.categories.map((category) => ({
        value: category.id,
        label: `${category.icon} ${category.name_ja} / ${category.name_zh}`,
      })),
    [data.categories],
  );

  if (loading) {
    return (
      <div className="container-page py-8">
        <Skeleton active paragraph={{ rows: 16 }} />
      </div>
    );
  }

  const productColumns = [
    {
      title: '商品',
      dataIndex: 'name_ja',
      render: (_: string, product: Product) => (
        <div className="flex min-w-[250px] items-center gap-3">
          <img src={product.image_url} alt={product.name_ja} className="h-12 w-12 rounded-lg object-cover" />
          <div className="min-w-0">
            <div className="line-clamp-1 text-[11px] font-bold text-[#3f2e24]">{product.name_ja}</div>
            <div className="mono mt-0.5 text-[8px] text-[#a18e7f]">
              #{product.id} · {product.code}
            </div>
          </div>
        </div>
      ),
    },
    {
      title: '分类',
      width: 110,
      render: (_: unknown, product: Product) => (
        <span className="text-[10px]">{product.category?.name_ja ?? '—'}</span>
      ),
    },
    {
      title: '最低价格',
      width: 100,
      render: (_: unknown, product: Product) => (
        <span className="mono text-[10px] font-bold text-brand-red">{yen(product.price)}</span>
      ),
    },
    {
      title: '总库存',
      width: 80,
      render: (_: unknown, product: Product) => (
        <span className={`mono font-bold ${product.stock === 0 ? 'text-[#b42318]' : 'text-[#2f855a]'}`}>
          {product.stock}
        </span>
      ),
    },
    {
      title: 'SKU',
      width: 60,
      render: (_: unknown, product: Product) => <Tag className="!m-0">{product.skus.length}</Tag>,
    },
    {
      title: '状态',
      width: 90,
      render: (_: unknown, product: Product) => (
        <Tag color={product.is_active ? 'success' : 'default'} className="!m-0">
          {product.is_active ? '销售中' : '已下架'}
        </Tag>
      ),
    },
    {
      title: '操作',
      width: 160,
      render: (_: unknown, product: Product) => (
        <div className="flex gap-1">
          <Button size="small" type="link" icon={<EditOutlined />} onClick={() => setEditingProduct(product)}>
            编辑
          </Button>
          <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => setAddSkuProduct(product)}>
            SKU
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="container-page py-7">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="section-eyebrow">SIMULATION BACK OFFICE</div>
          <h1 className="section-title mt-1">管理画面 / 后台</h1>
          <p className="mt-1 text-xs text-brand-muted">
            添加模拟商品、调整 SKU 价格与库存、查看用户、订单、机器人状态和系统事件。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Tag icon={<SafetyCertificateOutlined />} color="gold">
            本地管理后台 · 无真实权限系统
          </Tag>
          <Button icon={<ReloadOutlined spin={refreshing} />} onClick={() => void loadAdmin(true)}>
            刷新全部数据
          </Button>
        </div>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<DatabaseOutlined />}
        message="管理员实验说明"
        description="本后台没有真实登录鉴权，是供本地研究使用的模拟后台。修改库存会记录库存历史并通过 WebSocket 广播，可直接触发库存监控与实时性实验。"
        className="mb-5 !text-[11px]"
      />

      <div className="card-surface overflow-hidden">
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          className="px-4 pt-2 sm:px-5"
          items={[
            {
              key: 'products',
              label: <span><AppstoreOutlined /> 商品与库存</span>,
              children: (
                <div className="pb-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px] text-[#a08c7d]">
                      {data.products.length} 个模拟商品 · 点击行首展开可编辑 SKU 价格和库存
                    </div>
                    <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setActiveTab('create')}>
                      新增商品
                    </Button>
                  </div>
                  <Table<Product>
                    rowKey="id"
                    size="small"
                    dataSource={data.products}
                    columns={productColumns}
                    pagination={{ pageSize: 8, size: 'small' }}
                    scroll={{ x: 950 }}
                    className="data-table"
                    expandable={{
                      expandedRowRender: (product) => (
                        <div className="rounded-xl border border-[#eee2d7] bg-[#fdfaf6] p-3">
                          <div className="mb-2 flex items-center justify-between">
                            <div className="text-[10px] font-bold text-[#6f5748]">
                              {product.code} 的 SKU 列表
                            </div>
                            <Button
                              size="small"
                              icon={<PlusOutlined />}
                              onClick={() => setAddSkuProduct(product)}
                            >
                              新增 SKU
                            </Button>
                          </div>
                          <Table<Sku>
                            rowKey="id"
                            size="small"
                            dataSource={product.skus}
                            pagination={false}
                            className="data-table !bg-white"
                            columns={[
                              {
                                title: '规格',
                                dataIndex: 'spec_ja',
                                render: (value: string, sku) => (
                                  <div>
                                    <div className="text-[10px] font-semibold">{value}</div>
                                    <div className="mono text-[8px] text-[#a18d7d]">{sku.sku_code}</div>
                                  </div>
                                ),
                              },
                              {
                                title: '售价 / 库存',
                                width: 260,
                                render: (_: unknown, sku) => (
                                  <SkuEditor sku={sku} onSaved={() => void loadAdmin(true)} />
                                ),
                              },
                              {
                                title: '状态',
                                width: 80,
                                render: (_: unknown, sku) => (
                                  <Tag color={sku.is_active ? 'success' : 'default'} className="!m-0">
                                    {sku.is_active ? '在售' : '停用'}
                                  </Tag>
                                ),
                              },
                            ]}
                          />
                        </div>
                      ),
                      rowExpandable: () => true,
                    }}
                  />
                </div>
              ),
            },
            {
              key: 'create',
              label: <span><PlusOutlined /> 添加模拟商品</span>,
              children: (
                <div className="max-w-4xl pb-6">
                  <Form
                    form={createForm}
                    layout="vertical"
                    className="pt-2"
                    initialValues={{
                      shop_name: 'サクラマート公式ショップ',
                      image_key: 'default',
                      points_rate: 1,
                      is_featured: false,
                      is_flash_sale: false,
                      is_active: true,
                      stock: 10,
                      low_stock_threshold: 5,
                    }}
                  >
                    <div className="grid gap-x-4 sm:grid-cols-2">
                      <Form.Item name="name_ja" label="日文商品名" rules={[{ required: true, message: '请输入日文商品名' }]}>
                        <Input placeholder="例：架空ブレンド ドリップコーヒー" />
                      </Form.Item>
                      <Form.Item name="name_zh" label="中文商品名" rules={[{ required: true, message: '请输入中文商品名' }]}>
                        <Input placeholder="例：虚构拼配 挂耳咖啡" />
                      </Form.Item>
                      <Form.Item name="code" label="商品代码（可选）" tooltip="留空自动生成">
                        <Input placeholder="LAB-COFFEE-001" />
                      </Form.Item>
                      <Form.Item name="category_id" label="分类" rules={[{ required: true, message: '请选择分类' }]}>
                        <Select options={categoryOptions} placeholder="选择商品分类" />
                      </Form.Item>
                      <Form.Item name="shop_name" label="店铺名称" rules={[{ required: true }]}>
                        <Input />
                      </Form.Item>
                      <Form.Item name="image_key" label="本地商品插画" rules={[{ required: true }]}>
                        <Select options={ART_OPTIONS} />
                      </Form.Item>
                      <Form.Item name="list_price" label="标价（日元）" rules={[{ required: true }]}>
                        <InputNumber min={1} max={10000000} className="!w-full" prefix="¥" />
                      </Form.Item>
                      <Form.Item name="points_rate" label="积分返还率（%）">
                        <InputNumber min={0} max={20} className="!w-full" />
                      </Form.Item>
                    </div>
                    <div className="grid gap-x-4 sm:grid-cols-2">
                      <Form.Item name="description_ja" label="日文说明">
                        <Input.TextArea rows={3} placeholder="本地模拟商品说明" />
                      </Form.Item>
                      <Form.Item name="description_zh" label="中文说明">
                        <Input.TextArea rows={3} placeholder="本地模拟商品说明（中文）" />
                      </Form.Item>
                    </div>
                    <div className="mb-4 flex flex-wrap gap-6 rounded-xl border border-[#eee2d7] bg-[#faf7f2] px-4 py-3">
                      <Form.Item name="is_featured" label="注目商品" valuePropName="checked" className="!mb-0">
                        <Switch />
                      </Form.Item>
                      <Form.Item name="is_flash_sale" label="限时促销" valuePropName="checked" className="!mb-0">
                        <Switch />
                      </Form.Item>
                    </div>

                    <div className="mb-2 mt-2 text-xs font-bold text-[#4b372c]">初始 SKU</div>
                    <div className="grid gap-x-4 rounded-xl border border-[#eee2d7] bg-[#faf7f2] p-4 sm:grid-cols-3">
                      <Form.Item name="spec_ja" label="规格（日文）" rules={[{ required: true, message: '请输入规格' }]}>
                        <Input placeholder="標準 / 1個入" />
                      </Form.Item>
                      <Form.Item name="spec_zh" label="规格（中文）">
                        <Input placeholder="标准款" />
                      </Form.Item>
                      <Form.Item name="sku_code" label="SKU 代码（可选）">
                        <Input placeholder="自动生成" />
                      </Form.Item>
                      <Form.Item name="sku_price" label="SKU 售价" rules={[{ required: true, message: '请输入售价' }]}>
                        <InputNumber min={1} className="!w-full" prefix="¥" />
                      </Form.Item>
                      <Form.Item name="stock" label="初始库存" rules={[{ required: true }]}>
                        <InputNumber min={0} max={100000} className="!w-full" />
                      </Form.Item>
                      <Form.Item name="low_stock_threshold" label="低库存阈值" rules={[{ required: true }]}>
                        <InputNumber min={0} max={1000} className="!w-full" />
                      </Form.Item>
                    </div>
                    <Button type="primary" size="large" icon={<PlusOutlined />} loading={creating} onClick={() => void createProduct()}>
                      创建模拟商品
                    </Button>
                  </Form>
                </div>
              ),
            },
            {
              key: 'users',
              label: <span><TeamOutlined /> 模拟用户</span>,
              children: (
                <div className="pb-5">
                  <Table<User>
                    rowKey="id"
                    size="small"
                    dataSource={data.users}
                    pagination={false}
                    className="data-table"
                    columns={[
                      { title: 'ID', dataIndex: 'id', width: 60 },
                      {
                        title: '用户',
                        render: (_: unknown, user) => (
                          <div className="flex items-center gap-2">
                            <span className="grid h-7 w-7 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: user.avatar_color }}>
                              {user.display_name.slice(0, 1)}
                            </span>
                            <span className="text-[11px] font-semibold">{user.display_name}</span>
                          </div>
                        ),
                      },
                      { title: '邮箱', dataIndex: 'email' },
                      {
                        title: '角色',
                        dataIndex: 'is_admin',
                        render: (value: boolean) => (
                          <Tag color={value ? 'red' : 'default'} className="!m-0">
                            {value ? '管理员体验' : '普通买家'}
                          </Tag>
                        ),
                      },
                      { title: '创建时间', dataIndex: 'created_at', render: (value: string) => dateTime(value) },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'orders',
              label: <span><ShoppingOutlined /> 订单记录</span>,
              children: (
                <div className="pb-5">
                  <Table<Order>
                    rowKey="id"
                    size="small"
                    dataSource={data.orders}
                    pagination={{ pageSize: 10, size: 'small' }}
                    scroll={{ x: 800 }}
                    className="data-table"
                    expandable={{
                      expandedRowRender: (order) => (
                        <div className="space-y-2 rounded-lg bg-[#fdfaf6] p-3">
                          {order.items.map((item) => (
                            <div key={item.id} className="flex items-center justify-between text-[10px]">
                              <span>
                                {item.product_name} / {item.sku_label} × {item.quantity}
                              </span>
                              <span className="mono">{yen(item.subtotal)}</span>
                            </div>
                          ))}
                          {order.failure_reason && (
                            <div className="rounded-md bg-[#fff1ef] px-2 py-1 text-[9px] text-[#b42318]">
                              {order.failure_reason}
                            </div>
                          )}
                          <div className="mono text-[8px] text-[#a18d7d]">
                            idempotency: {order.idempotency_key}
                          </div>
                        </div>
                      ),
                    }}
                    columns={[
                      {
                        title: '订单号',
                        dataIndex: 'order_no',
                        width: 210,
                        render: (value: string) => <span className="mono text-[9px]">{value}</span>,
                      },
                      {
                        title: '状态',
                        dataIndex: 'status',
                        width: 80,
                        render: (value: string) => (
                          <Tag color={value === 'success' ? 'success' : 'error'} className="!m-0">
                            {value === 'success' ? '成功' : '失败'}
                          </Tag>
                        ),
                      },
                      { title: '用户', dataIndex: 'user_name', width: 110 },
                      {
                        title: '金额',
                        dataIndex: 'total',
                        width: 100,
                        render: (value: number) => <span className="mono">{yen(value)}</span>,
                      },
                      {
                        title: '来源 / 策略',
                        width: 150,
                        render: (_: unknown, order) => (
                          <span className="text-[9px] text-[#8e7b6d]">
                            {sourceLabels[order.source] || order.source} · {strategyLabels[order.strategy] || order.strategy}
                          </span>
                        ),
                      },
                      { title: '时间', dataIndex: 'created_at', width: 165, render: (value: string) => dateTime(value) },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'automation',
              label: <span><ExperimentOutlined /> 自动化状态</span>,
              children: (
                <div className="space-y-6 pb-5">
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <div className="text-xs font-bold text-[#4b372c]">库存监控任务</div>
                      <Tag icon={<ApiOutlined />}>{data.monitors.filter((item) => item.status === 'running').length} running</Tag>
                    </div>
                    <Table<Monitor>
                      rowKey="id"
                      size="small"
                      dataSource={data.monitors}
                      pagination={{ pageSize: 5, size: 'small' }}
                      scroll={{ x: 850 }}
                      className="data-table"
                      columns={[
                        { title: '#', dataIndex: 'id', width: 55 },
                        {
                          title: '任务 / SKU',
                          render: (_: unknown, monitor) => (
                            <div>
                              <div className="text-[10px] font-semibold">{monitor.name}</div>
                              <div className="mono text-[8px] text-[#a18d7d]">{monitor.sku_code}</div>
                            </div>
                          ),
                        },
                        {
                          title: '状态',
                          dataIndex: 'status',
                          width: 90,
                          render: (value: string) => (
                            <Tag color={value === 'running' ? 'processing' : value === 'failed' ? 'error' : 'default'} className="!m-0">
                              {monitorStatusLabels[value] || value}
                            </Tag>
                          ),
                        },
                        {
                          title: '轮询 / 已购',
                          width: 110,
                          render: (_: unknown, monitor) => (
                            <span className="mono text-[9px]">{monitor.checks_count} / {monitor.purchased_quantity}</span>
                          ),
                        },
                        {
                          title: '当前库存',
                          dataIndex: 'current_stock',
                          width: 90,
                          render: (value: number) => <span className="mono font-bold">{value}</span>,
                        },
                        {
                          title: '最后检查',
                          dataIndex: 'last_checked_at',
                          width: 160,
                          render: (value: string | null) => (
                            <span className="mono text-[9px]">{value ? dateTime(value) : '—'}</span>
                          ),
                        },
                      ]}
                    />
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <div className="text-xs font-bold text-[#4b372c]">最近并发实验</div>
                      <Tag icon={<ThunderboltOutlined />}>{data.races.length} runs</Tag>
                    </div>
                    <Table<RaceRun>
                      rowKey="id"
                      size="small"
                      dataSource={data.races}
                      pagination={false}
                      scroll={{ x: 800 }}
                      className="data-table"
                      columns={[
                        { title: 'Run', dataIndex: 'run_no', width: 190, render: (value: string) => <span className="mono text-[9px]">{value}</span> },
                        { title: '策略', dataIndex: 'strategy', width: 100, render: (value: string) => strategyLabels[value] || value },
                        {
                          title: '成功 / 失败',
                          width: 110,
                          render: (_: unknown, run) => <span className="mono text-[9px]">{run.success_count} / {run.failure_count}</span>,
                        },
                        {
                          title: '库存',
                          width: 90,
                          render: (_: unknown, run) => <span className="mono text-[9px]">{run.initial_stock} → {run.final_stock}</span>,
                        },
                        {
                          title: '一致性',
                          width: 80,
                          render: (_: unknown, run) => (
                            <Tag color={run.consistency_ok ? 'success' : 'error'} className="!m-0">
                              {run.consistency_ok ? 'OK' : '超卖'}
                            </Tag>
                          ),
                        },
                        { title: '时间', dataIndex: 'created_at', width: 160, render: (value: string) => dateTime(value) },
                      ]}
                    />
                  </div>
                </div>
              ),
            },
            {
              key: 'inventory',
              label: <span><InboxOutlined /> 库存历史</span>,
              children: (
                <div className="pb-5">
                  <Table<InventoryHistoryRow>
                    rowKey="id"
                    size="small"
                    dataSource={data.inventory}
                    pagination={{ pageSize: 12, size: 'small' }}
                    scroll={{ x: 850 }}
                    className="data-table"
                    columns={[
                      { title: '时间', dataIndex: 'created_at', width: 160, render: (value: string) => dateTime(value) },
                      {
                        title: '商品 / SKU',
                        render: (_: unknown, row) => (
                          <div>
                            <div className="text-[10px] font-semibold">{row.product_name}</div>
                            <div className="mono text-[8px] text-[#a18d7d]">{row.sku_code}</div>
                          </div>
                        ),
                      },
                      {
                        title: '变化',
                        dataIndex: 'change',
                        width: 75,
                        render: (value: number) => (
                          <span className={`mono font-bold ${value >= 0 ? 'text-[#2f855a]' : 'text-[#b42318]'}`}>
                            {value > 0 ? '+' : ''}{value}
                          </span>
                        ),
                      },
                      {
                        title: '调整前 → 调整后',
                        width: 130,
                        render: (_: unknown, row) => <span className="mono text-[9px]">{row.before_stock} → {row.after_stock}</span>,
                      },
                      { title: '原因', dataIndex: 'reason', width: 190 },
                      { title: '策略', dataIndex: 'strategy', width: 100, render: (value: string) => strategyLabels[value] || value },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'events',
              label: <span><UnorderedListOutlined /> 系统事件</span>,
              children: (
                <div className="pb-5">
                  <Table<SystemEvent>
                    rowKey="id"
                    size="small"
                    dataSource={data.events}
                    pagination={{ pageSize: 12, size: 'small' }}
                    scroll={{ x: 800 }}
                    className="data-table"
                    expandable={{
                      expandedRowRender: (event) => (
                        <pre className="mono max-h-56 overflow-auto rounded-lg bg-[#fbf7f1] p-3 text-[9px] leading-5">
                          {JSON.stringify(event.payload, null, 2)}
                        </pre>
                      ),
                    }}
                    columns={[
                      { title: '时间', dataIndex: 'created_at', width: 165, render: (value: string) => dateTime(value) },
                      { title: '分类', dataIndex: 'category', width: 90, render: (value: string) => categoryLabels[value] || value },
                      {
                        title: '级别',
                        dataIndex: 'level',
                        width: 75,
                        render: (value: string) => (
                          <Tag color={value === 'warning' ? 'warning' : value === 'error' ? 'error' : value === 'success' ? 'success' : 'default'} className="!m-0">
                            {value}
                          </Tag>
                        ),
                      },
                      { title: '事件类型', dataIndex: 'event_type', width: 190, render: (value: string) => <span className="mono text-[9px]">{value}</span> },
                      { title: '消息', dataIndex: 'message' },
                      { title: '来源', dataIndex: 'source', width: 100 },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      </div>

      <div className="simulation-note mt-5 p-4">
        <SafetyCertificateOutlined className="mr-2 text-brand-red" />
        修改商品/库存后会自动写入 InventoryHistory，并通过 WebSocket 广播。若正在运行监控任务，
        新的库存会成为一个补货事件，机器人可在下一个周期触发自动购买。
      </div>

      <Drawer
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title={`编辑商品 #${editingProduct?.id ?? ''}`}
        width={520}
        extra={
          <Button type="primary" loading={savingProduct} onClick={() => void saveProduct()}>
            保存
          </Button>
        }
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="name_ja" label="日文商品名" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="name_zh" label="中文商品名" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="shop_name" label="店铺名称">
            <Input />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="list_price" label="标价">
              <InputNumber min={1} className="!w-full" prefix="¥" />
            </Form.Item>
            <Form.Item name="points_rate" label="积分率 %">
              <InputNumber min={0} max={20} className="!w-full" />
            </Form.Item>
          </div>
          <Form.Item name="image_key" label="商品插画">
            <Select options={ART_OPTIONS} />
          </Form.Item>
          <Form.Item name="description_ja" label="日文说明">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="description_zh" label="中文说明">
            <Input.TextArea rows={3} />
          </Form.Item>
          <div className="grid grid-cols-3 gap-2">
            <Form.Item name="is_featured" label="注目" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="is_flash_sale" label="限时" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="is_active" label="在售" valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>
          <div className="rounded-xl bg-[#faf6f0] p-3 text-[10px] leading-5 text-[#917d6e]">
            商品价格展示取最低 SKU 价格；要修改具体价格和库存，请回到「商品与库存」展开 SKU。
          </div>
        </Form>
      </Drawer>

      <Modal
        open={Boolean(addSkuProduct)}
        title={`新增 SKU · ${addSkuProduct?.name_ja ?? ''}`}
        onCancel={() => setAddSkuProduct(null)}
        onOk={() => void saveSku()}
        okText="添加 SKU"
        confirmLoading={savingSku}
      >
        <Form form={skuForm} layout="vertical" className="pt-2">
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="spec_ja" label="规格（日文）" rules={[{ required: true }]}>
              <Input placeholder="例：大容量 1L" />
            </Form.Item>
            <Form.Item name="spec_zh" label="规格（中文）">
              <Input placeholder="例：大容量 1L" />
            </Form.Item>
          </div>
          <Form.Item name="sku_code" label="SKU 代码（可选）">
            <Input />
          </Form.Item>
          <div className="grid grid-cols-3 gap-3">
            <Form.Item name="price" label="售价" rules={[{ required: true }]}>
              <InputNumber min={1} className="!w-full" prefix="¥" />
            </Form.Item>
            <Form.Item name="stock" label="库存" rules={[{ required: true }]}>
              <InputNumber min={0} className="!w-full" />
            </Form.Item>
            <Form.Item name="low_stock_threshold" label="低库存阈值">
              <InputNumber min={0} className="!w-full" />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </div>
  );
}

function SkuEditor({ sku, onSaved }: { sku: Sku; onSaved: () => void }) {
  const { message } = App.useApp();
  const [price, setPrice] = useState(sku.price);
  const [stock, setStock] = useState(sku.stock);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPrice(sku.price);
    setStock(sku.stock);
  }, [sku.price, sku.stock]);

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/admin/skus/${sku.id}`, { price, stock });
      message.success(`SKU ${sku.sku_code} 已更新`);
      onSaved();
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <InputNumber
        min={1}
        size="small"
        value={price}
        onChange={(value) => setPrice(Number(value) || 1)}
        prefix="¥"
        className="!w-[110px]"
      />
      <InputNumber
        min={0}
        size="small"
        value={stock}
        onChange={(value) => setStock(Number(value) || 0)}
        className="!w-[82px]"
        addonBefore="庫"
      />
      <Tooltip title="保存 SKU 价格与库存">
        <Button size="small" type="primary" ghost loading={saving} onClick={() => void save()}>
          保存
        </Button>
      </Tooltip>
    </div>
  );
}
