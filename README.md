# 用户体验与人因测量平台

## 本地启动

需要 Node.js 18 或更高版本。

1. 将 `.env.example` 复制为项目根目录下的 `.env.local`。
2. 填写以下服务端环境变量：

```env
SILICONFLOW_API_KEY=你的 SiliconFlow API Key
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1
SILICONFLOW_MODEL=你使用的模型名称
```

3. 启动服务：

```bash
npm start
```

4. 浏览器访问 `http://localhost:3000`。

请勿直接双击 `index.html` 使用 AI 功能；`/api/translate` 由本地后端提供，API Key 不会发送到浏览器。

## AI 接口

- `POST /api/translate`：接收 `{ "texts": ["中文题目"] }`，返回 `{ "translations": ["English item"] }`。
- `POST /api/extract`：为原有 AI 题目提取功能提供服务端代理。

## 部署到 Vercel

项目根目录已包含 Vercel Functions 所需的 `api/translate.js` 和 `api/extract.js`。将仓库导入 Vercel 后，在项目的 Settings → Environment Variables 中配置：

- `SILICONFLOW_API_KEY`
- `SILICONFLOW_BASE_URL`
- `SILICONFLOW_MODEL`

三个变量应至少应用于 Production；如需测试 Preview 部署，也要勾选 Preview。添加或修改变量后必须重新部署，变量不会自动应用到旧部署。

不要上传 `.env.local`，也不要把真实 API Key 写入仓库。
