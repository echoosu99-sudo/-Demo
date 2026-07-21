const { callSiliconFlow, validateScales } = require('../lib/siliconflow');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '不支持的请求方法' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const scales = validateScales(body.scales);
    const prompt = `Extract only the question items from each Chinese scale. Remove titles, instructions, notes, and numbering. Return only a JSON object whose keys exactly match the supplied scale names and whose values are arrays of question strings.\n\n${JSON.stringify(scales)}`;
    const questions = await callSiliconFlow(prompt, 5000);
    if (!questions || Array.isArray(questions) || typeof questions !== 'object') {
      throw new Error('AI 返回的题目格式不正确');
    }
    return res.status(200).json({ questions });
  } catch (error) {
    const status = error.statusCode || (/环境变量/.test(error.message) ? 503 : 400);
    return res.status(status).json({ error: error.message || '服务器内部错误' });
  }
};
