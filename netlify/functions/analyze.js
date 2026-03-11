/**
 * POST /api/analyze
 * Body: { transactions: Array<{ date, type, description, category, amount }> }
 * Returns: { analysis: string }  (마크다운 형식)
 *
 * 환경변수 OPENAI_API_KEY 가 Netlify 대시보드에 설정되어 있어야 합니다.
 */

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let transactions;
  try {
    ({ transactions } = JSON.parse(event.body || '{}'));
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  if (!Array.isArray(transactions) || transactions.length === 0) {
    return { statusCode: 400, body: JSON.stringify({ error: 'transactions array required' }) };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, body: JSON.stringify({ error: 'OPENAI_API_KEY not set' }) };
  }

  // 전송 데이터 크기 제한: 최근 200건만
  const sample = transactions.slice(0, 200);

  // 요약 통계 계산 (프롬프트 토큰 절약)
  const totalIncome  = sample.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = sample.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  const byCategory = sample
    .filter(t => t.type === 'expense')
    .reduce((acc, t) => { acc[t.category] = (acc[t.category] || 0) + t.amount; return acc; }, {});

  const categorySummary = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, amt]) => `${cat}: ${amt.toLocaleString()}원`)
    .join(', ');

  const txLines = sample
    .map(t => `${t.date} | ${t.type === 'income' ? '수입' : '지출'} | ${t.category} | ${t.description} | ${t.amount.toLocaleString()}원`)
    .join('\n');

  const systemPrompt =
    `당신은 친절하고 유능한 가계부 분석 AI입니다. 사용자의 수입/지출 데이터를 분석하고 한국어로 통찰력 있는 피드백을 제공하세요.\n` +
    `다음 구조로 응답하세요 (마크다운 사용):\n` +
    `## 이번 달 총평\n(2~3문장 전반적 평가)\n\n` +
    `## 지출 분석\n(카테고리별 지출 현황과 특이점)\n\n` +
    `## 절약 팁\n(구체적이고 실천 가능한 팁 3가지, 불릿 리스트)\n\n` +
    `## 한 줄 조언\n(격려 또는 동기부여 한 문장)`;

  const userPrompt =
    `총 수입: ${totalIncome.toLocaleString()}원\n` +
    `총 지출: ${totalExpense.toLocaleString()}원\n` +
    `잔액: ${(totalIncome - totalExpense).toLocaleString()}원\n\n` +
    `카테고리별 지출: ${categorySummary || '없음'}\n\n` +
    `거래 내역 (최근 ${sample.length}건):\n${txLines}`;

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        max_tokens: 700,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user',   content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error('OpenAI error:', err);
      return { statusCode: 502, body: JSON.stringify({ error: 'OpenAI API error' }) };
    }

    const data     = await res.json();
    const analysis = data.choices?.[0]?.message?.content || '분석 결과를 가져올 수 없습니다.';

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ analysis }),
    };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
