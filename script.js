'use strict';

// ───────── 카테고리 아이콘 매핑 ─────────
const CATEGORY_ICONS = {
  '식비':     '🍽️',
  '교통':     '🚌',
  '쇼핑':     '🛍️',
  '문화/여가': '🎭',
  '의료/건강': '💊',
  '주거':     '🏠',
  '통신':     '📱',
  '교육':     '📚',
  '기타 지출': '💸',
  '급여':     '💰',
  '부업':     '💼',
  '투자':     '📈',
  '기타 수입': '💵',
};

// ───────── 상태 ─────────
let transactions = loadFromStorage();
let currentFilter = 'all';
let pendingDeleteId = null;

// ───────── DOM 참조 ─────────
const form           = document.getElementById('transaction-form');
const dateInput      = document.getElementById('date');
const typeSelect     = document.getElementById('type');
const descInput      = document.getElementById('description');
const categorySelect = document.getElementById('category');
const amountInput    = document.getElementById('amount');
const txList         = document.getElementById('transaction-list');
const emptyState     = document.getElementById('empty-state');
const totalIncomeEl  = document.getElementById('total-income');
const totalExpenseEl = document.getElementById('total-expense');
const balanceEl      = document.getElementById('balance');
const searchInput    = document.getElementById('search');
const filterBtns     = document.querySelectorAll('.filter-btn');
const clearAllBtn    = document.getElementById('clear-all');
const modalOverlay   = document.getElementById('modal-overlay');
const modalConfirm   = document.getElementById('modal-confirm');
const modalCancel    = document.getElementById('modal-cancel');

// ───────── 초기화 ─────────
function init() {
  // 오늘 날짜 기본값
  dateInput.value = todayString();
  render();

  // 이벤트 등록
  form.addEventListener('submit', handleAdd);
  searchInput.addEventListener('input', render);
  clearAllBtn.addEventListener('click', () => openModal(null));
  modalConfirm.addEventListener('click', confirmDelete);
  modalCancel.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      render();
    });
  });
}

// ───────── 거래 추가 ─────────
function handleAdd(e) {
  e.preventDefault();

  const amount = parseFloat(amountInput.value);
  if (!amount || amount <= 0) {
    alert('금액은 0보다 커야 합니다.');
    return;
  }

  const tx = {
    id:          crypto.randomUUID(),
    date:        dateInput.value,
    type:        typeSelect.value,
    description: descInput.value.trim(),
    category:    categorySelect.value,
    amount,
  };

  transactions.unshift(tx);
  saveToStorage();
  render();

  // 폼 부분 초기화 (날짜·구분은 유지)
  descInput.value  = '';
  amountInput.value = '';
  descInput.focus();
}

// ───────── 삭제 ─────────
function openModal(id) {
  pendingDeleteId = id;
  modalOverlay.classList.add('active');
}

function closeModal() {
  pendingDeleteId = null;
  modalOverlay.classList.remove('active');
}

function confirmDelete() {
  if (pendingDeleteId === null) {
    // 전체 삭제
    if (transactions.length === 0) { closeModal(); return; }
    transactions = [];
  } else {
    transactions = transactions.filter(tx => tx.id !== pendingDeleteId);
  }
  saveToStorage();
  render();
  closeModal();
}

// ───────── 렌더링 ─────────
function render() {
  const query = searchInput.value.trim().toLowerCase();

  // 필터 + 검색
  const filtered = transactions.filter(tx => {
    const matchType   = currentFilter === 'all' || tx.type === currentFilter;
    const matchSearch = !query || tx.description.toLowerCase().includes(query)
                                || tx.category.toLowerCase().includes(query);
    return matchType && matchSearch;
  });

  // 요약 업데이트
  updateSummary();

  // 목록 초기화
  txList.innerHTML = '';

  if (filtered.length === 0) {
    txList.appendChild(buildEmptyState(query || currentFilter !== 'all'));
    return;
  }

  // 날짜별 그룹화
  const groups = groupByDate(filtered);
  Object.keys(groups)
    .sort((a, b) => b.localeCompare(a))   // 최신 날짜 위로
    .forEach(date => {
      const groupEl = document.createElement('div');
      groupEl.className = 'date-group';

      const labelEl = document.createElement('div');
      labelEl.className = 'date-label';
      labelEl.textContent = formatDateLabel(date);
      groupEl.appendChild(labelEl);

      groups[date].forEach(tx => {
        groupEl.appendChild(buildTxItem(tx));
      });

      txList.appendChild(groupEl);
    });
}

function buildEmptyState(isFiltered) {
  const div = document.createElement('div');
  div.className = 'empty-state';
  if (isFiltered) {
    div.innerHTML = '<p>검색 결과가 없습니다.</p>';
  } else {
    div.innerHTML = '<p>아직 등록된 내역이 없습니다.</p><p>위 폼에서 수입 또는 지출을 추가해보세요!</p>';
  }
  return div;
}

function buildTxItem(tx) {
  const item = document.createElement('div');
  item.className = `transaction-item ${tx.type}`;
  item.dataset.id = tx.id;

  const sign   = tx.type === 'income' ? '+' : '-';
  const icon   = CATEGORY_ICONS[tx.category] || '💳';
  const amount = formatAmount(tx.amount);

  item.innerHTML = `
    <div class="tx-icon">${icon}</div>
    <div class="tx-info">
      <div class="tx-description">${escapeHtml(tx.description)}</div>
      <div class="tx-meta">
        <span class="tx-category-badge">${escapeHtml(tx.category)}</span>
        ${tx.type === 'income' ? '수입' : '지출'}
      </div>
    </div>
    <div class="tx-amount">${sign}${amount}</div>
    <button class="btn-delete" title="삭제" aria-label="삭제">✕</button>
  `;

  item.querySelector('.btn-delete').addEventListener('click', () => openModal(tx.id));
  return item;
}

// ───────── 요약 계산 ─────────
function updateSummary() {
  const totals = transactions.reduce(
    (acc, tx) => {
      if (tx.type === 'income')  acc.income  += tx.amount;
      else                       acc.expense += tx.amount;
      return acc;
    },
    { income: 0, expense: 0 }
  );

  const balance = totals.income - totals.expense;

  totalIncomeEl.textContent  = formatAmount(totals.income);
  totalExpenseEl.textContent = formatAmount(totals.expense);
  balanceEl.textContent      = (balance < 0 ? '-' : '') + formatAmount(Math.abs(balance));

  // 잔액 색상 조정
  const balanceCard = balanceEl.closest('.balance-card');
  balanceCard.style.borderTopColor =
    balance < 0 ? 'var(--expense-color)'
    : balance > 0 ? 'var(--balance-color)'
    : 'var(--text-secondary)';
  balanceEl.style.color =
    balance < 0 ? 'var(--expense-color)'
    : balance > 0 ? 'var(--balance-color)'
    : 'var(--text-secondary)';
}

// ───────── 유틸 ─────────
function groupByDate(txs) {
  return txs.reduce((acc, tx) => {
    (acc[tx.date] = acc[tx.date] || []).push(tx);
    return acc;
  }, {});
}

function formatDateLabel(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const today = new Date(todayString() + 'T00:00:00');
  const diff = Math.round((today - d) / 86400000);

  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  const wd = weekdays[d.getDay()];
  const base = `${d.getMonth() + 1}월 ${d.getDate()}일 (${wd})`;

  if (diff === 0) return `오늘 · ${base}`;
  if (diff === 1) return `어제 · ${base}`;
  return base;
}

function formatAmount(n) {
  return '₩' + Math.round(n).toLocaleString('ko-KR');
}

function todayString() {
  return new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ───────── localStorage ─────────
function saveToStorage() {
  localStorage.setItem('month_money_transactions', JSON.stringify(transactions));
}

function loadFromStorage() {
  try {
    return JSON.parse(localStorage.getItem('month_money_transactions')) || [];
  } catch {
    return [];
  }
}

// ───────── AI: DOM 참조 ─────────
const aiBadge      = document.getElementById('ai-badge');
const aiStatus     = document.getElementById('ai-status');
const btnAnalyze   = document.getElementById('btn-analyze');
const aiPanel      = document.getElementById('ai-panel');
const aiPanelClose = document.getElementById('ai-panel-close');
const aiLoading    = document.getElementById('ai-loading');
const aiResult     = document.getElementById('ai-result');

// ───────── AI: 카테고리 자동 추천 ─────────
let aiSuggestTimer = null;

function initAI() {
  // 항목 입력 후 잠시 기다렸다 추천 (300ms debounce)
  descInput.addEventListener('input', () => {
    clearTimeout(aiSuggestTimer);
    aiBadge.classList.add('hidden');
    aiStatus.textContent = '';

    const val = descInput.value.trim();
    if (val.length < 2) return;

    aiSuggestTimer = setTimeout(() => suggestCategory(val), 400);
  });

  // 직접 수정 시 AI 추천 뱃지 숨기기
  typeSelect.addEventListener('change',     () => aiBadge.classList.add('hidden'));
  categorySelect.addEventListener('change', () => aiBadge.classList.add('hidden'));

  // AI 분석 버튼
  btnAnalyze.addEventListener('click', analyzeSpending);
  aiPanelClose.addEventListener('click', () => { aiPanel.hidden = true; });
}

async function suggestCategory(description) {
  aiStatus.textContent = '✨ AI가 카테고리를 분석 중…';

  try {
    const res = await fetch('/api/categorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description }),
    });

    if (!res.ok) throw new Error('API error');

    const { type, category } = await res.json();

    // 현재 입력값이 바뀌지 않았을 때만 반영
    if (descInput.value.trim() !== description) return;

    typeSelect.value     = type;
    categorySelect.value = category;

    aiBadge.classList.remove('hidden');
    aiStatus.textContent = `→ ${type === 'income' ? '수입' : '지출'} / ${category} 으로 추천됐어요`;
  } catch {
    aiStatus.textContent = '';  // 실패 시 조용히 무시
  }
}

// ───────── AI: 소비 패턴 분석 ─────────
async function analyzeSpending() {
  if (transactions.length === 0) {
    alert('분석할 거래 내역이 없습니다. 먼저 내역을 추가해주세요.');
    return;
  }

  // 패널 열기 & 로딩 상태
  aiPanel.hidden = false;
  aiLoading.style.display = 'flex';
  aiResult.classList.add('hidden');
  aiResult.innerHTML = '';
  btnAnalyze.disabled = true;

  // 패널로 부드럽게 스크롤
  aiPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactions }),
    });

    if (!res.ok) throw new Error('API error');

    const { analysis } = await res.json();

    aiLoading.style.display = 'none';
    aiResult.classList.remove('hidden');
    aiResult.innerHTML = markdownToHtml(analysis);
  } catch {
    aiLoading.style.display = 'none';
    aiResult.classList.remove('hidden');
    aiResult.innerHTML = '<p style="color:var(--expense-color)">분석 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.</p>';
  } finally {
    btnAnalyze.disabled = false;
  }
}

// 간단한 마크다운 → HTML 변환 (## h2, **, * 리스트, 줄바꿈)
function markdownToHtml(md) {
  return md
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')  // XSS 방지 먼저
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^\* (.+)$/gm, '<li>$1</li>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>[\s\S]*?<\/li>)/g, (m) => `<ul>${m}</ul>`)
    // 연속 ul 합치기
    .replace(/<\/ul>\s*<ul>/g, '')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^(?!<[hup])(.+)/gm, '<p>$1</p>')
    .replace(/<p><\/p>/g, '');
}

// ───────── 시작 ─────────
init();
initAI();
