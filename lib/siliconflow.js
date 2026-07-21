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
    const message = data?.error?.message || data?.message || `SiliconFlow 请求失败（${response.status}）`;
    const error = new Error(message);
    error.statusCode = response.status;
    throw error;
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

function validateScales(scales) {
  if (!Array.isArray(scales) || scales.length === 0 || scales.length > 30) {
    throw new Error('scales 必须是包含 1 至 30 份量表的数组');
  }
  return scales.map(scale => {
    if (!scale || typeof scale.name !== 'string' || typeof scale.rawText !== 'string') {
      throw new Error('量表名称和原始文本不能为空');
    }
    return { name: scale.name.slice(0, 200), rawText: scale.rawText.slice(0, 20000) };
  });
}

module.exports = { callSiliconFlow, validateTexts, validateScales };
