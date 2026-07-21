const { callSiliconFlow, validateTexts } = require('../lib/siliconflow');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '不支持的请求方法' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const texts = validateTexts(body.texts);
    const prompt = `Translate each Chinese psychology or user-experience scale item below into natural academic English. Preserve meaning, tone, and order. Return only a JSON array of translated strings with exactly ${texts.length} items.\n\n${JSON.stringify(texts)}`;
    const translations = await callSiliconFlow(prompt);
    if (!Array.isArray(translations) || translations.length !== texts.length ||
        translations.some(item => typeof item !== 'string')) {
      throw new Error('AI 返回的翻译数量或格式不正确');
    }
    return res.status(200).json({ translations });
  } catch (error) {
    const status = error.statusCode || (/环境变量/.test(error.message) ? 503 : 400);
    return res.status(status).json({ error: error.message || '服务器内部错误' });
  }
};
