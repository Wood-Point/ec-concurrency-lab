import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/ja';

dayjs.extend(utc);
dayjs.extend(relativeTime);
dayjs.locale('ja');

export function yen(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `¥${Math.round(value).toLocaleString('ja-JP')}`;
}

export function number(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value.toLocaleString('ja-JP');
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs.utc(value).local().format('YYYY/MM/DD HH:mm:ss');
}

export function shortTime(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs.utc(value).local().format('HH:mm:ss');
}

export function relative(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs.utc(value).local().fromNow();
}

export function percent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return '—';
  return `${value.toFixed(digits)}%`;
}

export function maskKey(value: string | null | undefined): string {
  if (!value) return '—';
  if (value.length <= 26) return value;
  return `${value.slice(0, 14)}…${value.slice(-8)}`;
}

export const sourceLabels: Record<string, string> = {
  storefront: '商品页直购',
  cart: '购物车结算',
  bot: '监控机器人',
  experiment: '实验中心',
  race: '并发实验',
  seed: '种子数据',
  admin: '管理后台',
};

export const categoryLabels: Record<string, string> = {
  order: '订单',
  inventory: '库存',
  monitor: '监控',
  bot: '机器人',
  race: '并发',
  experiment: '实验',
  system: '系统',
  admin: '后台',
  campaign: '活动',
};

export const levelLabels: Record<string, string> = {
  info: '信息',
  success: '成功',
  warning: '警告',
  error: '错误',
};

export const monitorStatusLabels: Record<string, string> = {
  idle: '待启动',
  running: '监控中',
  completed: '已完成',
  stopped: '已停止',
  failed: '异常',
};

export const strategyLabels: Record<string, string> = {
  none: '无锁演示',
  atomic: '原子扣减',
  optimistic: '乐观锁',
  pessimistic: '悲观锁',
  queue: '并发队列',
  manual: '人工',
  seed: '种子',
  admin: '后台',
  experiment: '实验',
};

export const modeLabels: Record<string, string> = {
  sequential: '单线程顺序',
  concurrent: '并发机器人',
  multi_user: '多用户并发',
};

export function truncate(value: string, length = 80): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length)}…`;
}
