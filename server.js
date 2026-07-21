const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
require('dotenv').config({ path: path.join(ROOT, '.env.local') });

const PORT = Number(process.env.PORT) || 3000;

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw new Error('请求内容过大');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new Error('请求体必须是有效的 JSON');
  }
}

function getSiliconFlowConfig() {
  const apiKey = process.env.SILICONFLOW_API_KEY;
  const baseUrl = process.env.SILICONFLOW_BASE_URL;
  const model = process.env.SILICONFLOW_MODEL;
  if (!apiKey || !baseUrl || !model) {
    throw new Error('服务端缺少 SiliconFlow 环境变量配置');
  }
  const endpoint = /\/chat\/completions\/?$/.test(baseUrl)
    ? baseUrl
    : `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  return { apiKey, endpoint, model };
}

function extractJson(text) {
  const cleaned = String(text || '').replace(/```(?:json)?|```/gi, '').trim();
  const arrayStart = cleaned.indexOf('[');
  const objectStart = cleaned.indexOf('{');
  const start = arrayStart < 0 ? objectStart
    : objectStart < 0 ? arrayStart
    : Math.min(arrayStart, objectStart);
  if (start < 0) throw new Error('AI 返回内容不是有效 JSON');
  const opening = cleaned[start];
  const end = cleaned.lastIndexOf(opening === '[' ? ']' : '}');
  if (end < start) throw new Error('AI 返回内容不是有效 JSON');
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function callSiliconFlow(prompt, maxTokens = 3000) {
  const { apiKey, endpoint, model } = getSiliconFlowConfig();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: 'You are a precise bilingual research-scale assistant. Return only valid JSON.' },
        { role: 'user', content: prompt }
      ]
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `SiliconFlow 请求失败（${response.status}）`;
    throw new Error(message);
  }
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('SiliconFlow 未返回有效内容');
  return extractJson(content);
}

function validateTexts(texts) {
  if (!Array.isArray(texts) || texts.length === 0) throw new Error('texts 必须是非空数组');
  if (texts.length > 100) throw new Error('单次最多翻译 100 道题目');
  return texts.map(text => {
    if (typeof text !== 'string' || !text.trim()) throw new Error('题目必须是非空文本');
    if (text.length > 2000) throw new Error('单道题目长度不能超过 2000 个字符');
    return text.trim();
  });
}

async function handleTranslate(req, res) {
  const body = await readJson(req);
  const texts = validateTexts(body.texts);
  const prompt = `Translate each Chinese psychology or user-experience scale item below into natural academic English. Preserve meaning, tone, and order. Return only a JSON array of translated strings with exactly ${texts.length} items.\n\n${JSON.stringify(texts)}`;
  const translations = await callSiliconFlow(prompt);
  if (!Array.isArray(translations) || translations.length !== texts.length ||
      translations.some(item => typeof item !== 'string')) {
    throw new Error('AI 返回的翻译数量或格式不正确');
  }
  sendJson(res, 200, { translations });
}

async function handleExtract(req, res) {
  const body = await readJson(req);
  if (!Array.isArray(body.scales) || body.scales.length === 0 || body.scales.length > 30) {
    throw new Error('scales 必须是包含 1 至 30 份量表的数组');
  }
  const scales = body.scales.map(scale => {
    if (!scale || typeof scale.name !== 'string' || typeof scale.rawText !== 'string') {
      throw new Error('量表名称和原始文本不能为空');
    }
    return { name: scale.name.slice(0, 200), rawText: scale.rawText.slice(0, 20000) };
  });
  const prompt = `Extract only the question items from each Chinese scale. Remove titles, instructions, notes, and numbering. Return only a JSON object whose keys exactly match the supplied scale names and whose values are arrays of question strings.\n\n${JSON.stringify(scales)}`;
  const questions = await callSiliconFlow(prompt, 5000);
  if (!questions || Array.isArray(questions) || typeof questions !== 'object') {
    throw new Error('AI 返回的题目格式不正确');
  }
  sendJson(res, 200, { questions });
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res) {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.resolve(ROOT, relativePath);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    sendJson(res, 403, { error: '禁止访问' });
    return;
  }
  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) {
      sendJson(res, 404, { error: '未找到资源' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/translate') {
      await handleTranslate(req, res);
      return;
    }
    if (req.method === 'POST' && req.url === '/api/extract') {
      await handleExtract(req, res);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res);
      return;
    }
    sendJson(res, 405, { error: '不支持的请求方法' });
  } catch (error) {
    const status = /环境变量/.test(error.message) ? 503 : 400;
    sendJson(res, status, { error: error.message || '服务器内部错误' });
  }
});

server.listen(PORT, () => {
  console.log(`用户体验与人因测量平台已启动：http://localhost:${PORT}`);
});
