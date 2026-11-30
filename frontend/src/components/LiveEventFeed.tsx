import type { ReactNode } from 'react';
import {
  BellOutlined,
  BugOutlined,
  ExperimentOutlined,
  EyeOutlined,
  FireOutlined,
  InboxOutlined,
  SettingOutlined,
  ShoppingOutlined,
  ThunderboltOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { Empty, Tag } from 'antd';
import { categoryLabels, shortTime } from '../lib/format';
import type { SystemEvent } from '../lib/types';

interface Props {
  events: SystemEvent[];
  limit?: number;
  maxHeightClass?: string;
  compact?: boolean;
  emptyText?: string;
}

const categoryIcons: Record<string, ReactNode> = {
  order: <ShoppingOutlined />,
  inventory: <InboxOutlined />,
  monitor: <EyeOutlined />,
  bot: <BugOutlined />,
  race: <ThunderboltOutlined />,
  experiment: <ExperimentOutlined />,
  system: <SettingOutlined />,
  admin: <ToolOutlined />,
  campaign: <FireOutlined />,
};

const levelStyles: Record<string, string> = {
  success: 'bg-[#eaf6ef] text-[#2f855a] border-[#c6e5d3]',
  info: 'bg-[#f3f5f7] text-[#526273] border-[#dce3e8]',
  warning: 'bg-[#fff6e5] text-[#a46600] border-[#f4ddb1]',
  error: 'bg-[#fff0f0] text-[#b42318] border-[#f3c9c5]',
};

export default function LiveEventFeed({
  events,
  limit = 30,
  maxHeightClass = 'max-h-[480px]',
  compact = false,
  emptyText = '还没有事件。运行监控、实验或补货后，事件会实时出现在这里。',
}: Props) {
  const visible = events.slice(0, limit);
  if (!visible.length) {
    return (
      <div className="py-8">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span className="text-xs text-[#9d8b7d]">{emptyText}</span>} />
      </div>
    );
  }
  return (
    <div className={`scroll-thin overflow-y-auto pr-1 ${maxHeightClass}`}>
      <div className="space-y-2">
        {visible.map((event) => {
          const style = levelStyles[event.level] || levelStyles.info;
          return (
            <div
              key={`${event.id}-${event.event_type}`}
              className={`rounded-xl border border-[#efe6dc] bg-white/80 transition hover:border-[#e2d1c2] ${
                compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border text-[11px] ${style}`}>
                  {categoryIcons[event.category] || <BellOutlined />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Tag
                      bordered={false}
                      className="!m-0 !bg-transparent !px-0 !text-[9px] !font-bold !leading-none !text-[#9a8474]"
                    >
                      {categoryLabels[event.category] || event.category}
                    </Tag>
                    <span className="mono ml-auto text-[9px] text-[#b3a294]">
                      {shortTime(event.created_at)}
                    </span>
                  </div>
                  <div className={`mt-0.5 leading-relaxed text-[#4d3d33] ${compact ? 'text-[11px]' : 'text-xs'}`}>
                    {event.message}
                  </div>
                  {(event.source || event.event_type) && (
                    <div className="mt-1 truncate text-[9px] text-[#b2a092]">
                      {event.event_type}
                      {event.source ? ` · ${event.source}` : ''}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
