/**
 * POST /api/categorize
 * Body: { description: string }
 * Returns: { type: "income"|"expense", category: string }
 *
 * 환경변수 OPENAI_API_KEY 가 Netlify 대시보드에 설정되어 있어야 합니다.
 */

const CATEGORIES = [
  '식비', '교통', '쇼핑', '문화/여가', '의료/건강',
  '주거', '통신', '교육', '기타 지출',
  '급여', '부업', '투자', '기타 수입',
];

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let description;
  try {
    ({ description } = JSON.parse(event.body || '{}'));
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  if (!description || description.trim().length < 2) {
    return { statusCode: 400, body: JSON.stringify({ error: 'description too short' }) };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, body: JSON.stringify({ error: 'OPENAI_API_KEY not set' }) };
  }

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        max_tokens: 60,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              `당신은 한국 가계부 카테고리 분류 전문가입니다.\n` +
              `사용자가 입력한 항목명을 보고 가장 적합한 카테고리와 수입/지출 여부를 JSON으로 반환하세요.\n` +
              `사용 가능한 카테고리: ${CATEGORIES.join(', ')}\n` +
              `반드시 다음 JSON 형식으로만 응답: {"type":"income" 또는 "expense","category":"카테고리명"}`,
          },
          {
            role: 'user',
            content: `항목명: "${description.trim()}"`,
          },
        ],
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error('OpenAI error:', err);
      return { statusCode: 502, body: JSON.stringify({ error: 'OpenAI API error' }) };
    }

    const data = await res.json();
    const raw  = data.choices?.[0]?.message?.content;
    const result = JSON.parse(raw);

    // 유효성 검증
    if (!['income', 'expense'].includes(result.type) || !CATEGORIES.includes(result.category)) {
      return { statusCode: 200, body: JSON.stringify({ type: 'expense', category: '기타 지출' }) };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
