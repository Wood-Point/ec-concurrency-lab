import React from 'react';
import ReactDOM from 'react-dom/client';
import { App as AntApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import 'antd/dist/reset.css';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#c62828',
          colorInfo: '#c62828',
          colorSuccess: '#2f855a',
          colorWarning: '#d97706',
          colorError: '#c53030',
          colorText: '#251b17',
          colorTextSecondary: '#7a6d64',
          colorBorder: '#e8ded4',
          colorBgLayout: '#f7f3ec',
          borderRadius: 10,
          borderRadiusLG: 16,
          fontFamily:
            '"Yu Gothic", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Microsoft YaHei", sans-serif',
          controlHeight: 38,
        },
        components: {
          Button: {
            fontWeight: 600,
            primaryShadow: '0 6px 16px rgba(198, 40, 40, 0.18)',
          },
          Card: { borderRadiusLG: 18 },
          Table: { headerBg: '#fbf8f3', headerColor: '#6f5c51' },
          Tabs: { itemSelectedColor: '#c62828', inkBarColor: '#c62828' },
          Menu: { itemSelectedColor: '#c62828' },
        },
      }}
    >
      <AntApp>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  </React.StrictMode>,
);
