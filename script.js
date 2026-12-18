(() => {
    'use strict';

    // common.js (index.html <head>에서 먼저 로드됨)
    const { formatNumber, formatMoney, toast, copyText } = window.Util;

    // 쉼표가 포함된 일반 화폐 형식으로 변환 (예: 100,000,000원)
    const formatMoneyComma = (amount) => {
        const n = Math.max(0, Math.round(Number(amount) || 0));
        return formatNumber(n) + '원';
    };

    // =========================================================
    // ⚙ 설정값
    // =========================================================
    const MAX_QTY = 999;                 // 품목당 최대 수량 (별도 max가 없는 경우)
    const MAX_BM_DIGITS = 13;            // 검은돈 입력 최대 자릿수
    const MAX_CONTRACT_DIGITS = 13;      // 청부 RP 금액 입력 최대 자릿수

    const BM_RECEIVE_PCT = 70;           // 검은돈 환전 실수령 비율(%) → 수수료 30%

    const CONTRACT_MIN = 1_000_000_000;  // 청부 RP 금액 범위: 10억 ~ 30억 (유동적)
    const CONTRACT_MAX = 3_000_000_000;

    // drugSales: 마약판매금 30% 계산 대상 / max: 하루 구매제한
    const items = [
        { id: 'ticket', name: '마약 공장 입장권', price: 20_000_000, category: 'drug' },
        { id: 'raw', name: '마약 원료', price: 100_000_000, category: 'drug', drugSales: true, unit: { per: 100, label: '개' } },
        { id: 'finished', name: '마약 완제품', price: 200_000_000, category: 'drug', drugSales: true, unit: { per: 100, label: '개' } },
        { id: 'carbine', name: '카빈', price: 100_000_000, category: 'weapon' },
        { id: 'assault', name: '어썰트', price: 100_000_000, category: 'weapon' },
        { id: 'ap', name: 'AP', price: 100_000_000, category: 'weapon' },
        { id: 'smg', name: 'SMG', price: 50_000_000, category: 'weapon' },
        { id: 'melee', name: '근접무기', price: 10_000_000, category: 'weapon' },
        { id: 'ammo', name: '탄약', price: 10_000_000, category: 'weapon', unit: { per: 100, label: '발' } },
        { id: 'c4', name: 'C4', price: 50_000_000, category: 'weapon', max: 20 }
    ];
    // =========================================================

    const $ = (id) => document.getElementById(id);
    const byId = new Map(items.map(i => [i.id, i]));
    const qty = Object.fromEntries(items.map(i => [i.id, 0]));
    const bm = { input: 0, receive: 0 };   // 검은돈: 입력 원금 / 실수령액
    const contract = { amount: 0 };        // 청부 RP 금액

    const ui = { qtyInputs: new Map(), counts: new Map() };
    const maxOf = (id) => byId.get(id).max ?? MAX_QTY;

    const withRaw = (n) => `${formatMoneyComma(n)} (${formatNumber(n)})`;
    const EMPTY_SUMMARY = '<p class="empty-msg">선택된 물품이 없습니다.</p>';

    const renderItem = ({ id, name, price, unit, max }) => `
        <div class="item-row">
            <div class="item-info">
                <span class="item-name">${name}${unit ? `<span class="item-count" data-count="${id}"></span>` : ''}</span>
                <span class="item-price">${formatMoneyComma(price)}${unit ? ` / ${unit.per}${unit.label}` : ''}${max ? `<span class="item-limit">하루 구매제한 ${max}개</span>` : ''}</span>
            </div>
            <div class="input-group">
                <button type="button" data-action="dec" data-id="${id}" aria-label="${name} 감소">−</button>
                <input type="number" inputmode="numeric" data-id="${id}"
                       value="0" min="0" max="${max ?? MAX_QTY}" aria-label="${name} 수량">
                <button type="button" data-action="inc" data-id="${id}" aria-label="${name} 증가">+</button>
            </div>
        </div>`;

    const render = () => {
        const app = $('items-container');
        const list = (cat) => items.filter(i => i.category === cat).map(renderItem).join('');
        const bmFeePct = 100 - BM_RECEIVE_PCT;

        app.innerHTML = `
            <div class="grid-col">
            <div class="card card-drug"><h2>💊 마약</h2>${list('drug')}</div>
            <div class="card card-calc">
                <h2>💰 검은돈 환전</h2>
                <div class="black-money-calculator">
                    <p class="muted exch-note">검은돈 환전 수수료 ${bmFeePct}% 차감 후 계산</p>
                    <div class="exch-label-row">
                        <label for="bm-input" class="exch-label">검은돈 금액 입력</label>
                        <span id="bm-input-korean" class="exch-korean"></span>
                    </div>
                    <input type="text" id="bm-input" inputmode="numeric" autocomplete="off" placeholder="금액을 입력하세요 (예: 100,000,000)">
                    <div class="bm-result">
                        <span class="exch-fee-label">수수료 차감 (${bmFeePct}%):</span>
                        <span id="bm-fee"></span>
                    </div>
                    <div class="bm-result bm-receive-row">
                        <div class="exch-receive"><span>실수령액 (${BM_RECEIVE_PCT}%):</span><span id="bm-receive"></span></div>
                        <span id="bm-receive-raw" class="muted exch-raw"></span>
                    </div>
                </div>
            </div>
            </div>
            <div class="grid-col">
            <div class="card card-weapon"><h2>🔫 무기·탄약·폭발물</h2>${list('weapon')}</div>
            <div class="card card-contract">
                <h2>🎯 청부 RP</h2>
                <div class="black-money-calculator">
                    <p class="muted exch-note">${formatMoney(CONTRACT_MIN)} ~ ${formatMoney(CONTRACT_MAX)} 내 유동적으로 진행</p>
                    <div class="exch-label-row">
                        <label for="contract-input" class="exch-label">청부 금액 입력</label>
                        <span id="contract-korean" class="exch-korean"></span>
                    </div>
                    <input type="text" id="contract-input" inputmode="numeric" autocomplete="off" placeholder="금액을 입력하세요 (예: 1,000,000,000)">
                    <p id="contract-warn" class="exch-warn" role="alert" hidden>
                        정해진 범위(${formatMoney(CONTRACT_MIN)} ~ ${formatMoney(CONTRACT_MAX)})를 벗어난 금액입니다.
                    </p>
                </div>
            </div>
            </div>`;

        app.querySelectorAll('input[data-id]').forEach(el => ui.qtyInputs.set(el.dataset.id, el));
        app.querySelectorAll('[data-count]').forEach(el => ui.counts.set(el.dataset.count, el));
        ui.grandTotal = $('grand-total');
        ui.headerTotal = $('header-total');
        ui.headerDrug30 = $('header-drug-30-val');
        ui.headerDrug30BadgeWrap = $('header-drug-30-badge-wrap');
        ui.headerSettle = $('header-settle');
        ui.summaryList = $('summary-list');
        ui.copyText = $('copy-text');
    };

    const buildSettleHTML = (total) => {
        const receive = bm.receive;
        const diff = Math.abs(receive - total);
        const isRemain = receive >= total;
        const label = (t) => `<span class="header-total-label">${t}</span>`;
        const rawNumStr = String(diff);
        const icon = isRemain ? '💵' : '⚠️';
        const badgeClass = isRemain ? 'raw-copy-badge' : 'raw-copy-badge red';

        return {
            receive, isRemain, diff,
            html: `<span class="settle-badge-icon" style="margin-right: 4px;">${icon}</span>` +
                `${label(isRemain ? '손님에게 드릴 돈' : '부족한 금액')}` +
                `<span class="header-settle-val">${formatMoneyComma(diff)}</span>` +
                ` <button type="button" class="${badgeClass}" data-raw="${rawNumStr}" title="클릭시 복사">${rawNumStr}</button>`
        };
    };

    const updateTotals = () => {
        let total = 0;
        let drugSalesTotal = 0;
        const selected = [];
        for (const item of items) {
            const count = qty[item.id];
            if (!count) continue;
            const subtotal = item.price * count;
            total += subtotal;
            if (item.drugSales) {
                drugSalesTotal += subtotal;
            }
            selected.push({ label: `${item.name} x ${count}${unitSuffix(item, count)}`, subtotal });
        }
        if (contract.amount > 0) {
            total += contract.amount;
            selected.push({ label: '청부 RP', subtotal: contract.amount });
        }

        const totalText = formatMoneyComma(total);
        ui.grandTotal.textContent = totalText;
        ui.headerTotal.textContent = totalText;

        // 마약 원료 및 완제품 가격 총합 기준 30% 계산
        const drugSales30Val = Math.round(drugSalesTotal * 0.3);
        if (ui.headerDrug30) {
            ui.headerDrug30.textContent = formatMoneyComma(drugSales30Val);
        }
        if (ui.headerDrug30BadgeWrap) {
            ui.headerDrug30BadgeWrap.innerHTML = drugSales30Val > 0
                ? `<button type="button" class="raw-copy-badge blue" data-raw="${drugSales30Val}" title="클릭시 복사">${drugSales30Val}</button>`
                : '';
        }

        // 검은돈에 실제 값이 입력되었을 때만 정산 상자 표시
        const hasExchangeInput = bm.input > 0;
        const settle = hasExchangeInput ? buildSettleHTML(total) : null;

        ui.headerSettle.hidden = !hasExchangeInput;
        if (hasExchangeInput) {
            ui.headerSettle.classList.toggle('short', !settle.isRemain);
            ui.headerSettle.innerHTML = settle.html;
        } else {
            ui.headerSettle.innerHTML = '';
        }

        const sections = [];
        if (selected.length) {
            const lines = selected.map(({ label, subtotal }) => `- ${label} : ${formatMoneyComma(subtotal)}`);
            sections.push(['[ 물품 구매 내역 ]', ...lines, '', `총합계: ${totalText}`, `마약판매금 30%: ${formatMoneyComma(drugSales30Val)}`].join('\n'));
        }
        if (hasExchangeInput) {
            const lines = ['[ 환전 정산 ]'];
            lines.push(`검은돈 입력 금액: ${formatMoneyComma(bm.input)}`,
                `검은돈 환전 후 금액 (${BM_RECEIVE_PCT}%): ${formatMoneyComma(bm.receive)}`);
            lines.push(`물품 총합계: -${totalText}`,
                `${settle.isRemain ? '손님에게 드릴 돈' : '부족한 금액'}: ${formatMoneyComma(settle.diff)} (${settle.diff})`);
            sections.push(lines.join('\n'));
        }

        ui.summaryList.innerHTML = selected.length
            ? selected.map(({ label, subtotal }) => `<div class="summary-row">
                    <span>${label}</span>
                    <span class="summary-price">${formatMoneyComma(subtotal)}</span>
                </div>`).join('')
            : EMPTY_SUMMARY;
        ui.copyText.value = sections.join('\n\n');
    };

    const unitSuffix = ({ unit }, count) =>
        unit ? ` (${formatNumber(count * unit.per)}${unit.label})` : '';

    const applyQty = (id, value, syncInput = true) => {
        const v = Math.min(maxOf(id), Math.max(0, parseInt(value, 10) || 0));
        qty[id] = v;
        if (syncInput) ui.qtyInputs.get(id).value = v;
        const countEl = ui.counts.get(id);
        if (countEl) countEl.textContent = `(${formatNumber(v * byId.get(id).unit.per)}${byId.get(id).unit.label})`;
    };

    const setQty = (id, value, syncInput = true) => {
        const cap = maxOf(id);
        if (cap < MAX_QTY && (parseInt(value, 10) || 0) > cap) {
            toast(`${byId.get(id).name}은(는) 하루 최대 ${cap}개까지 구매할 수 있습니다.`);
            syncInput = true;
        }
        applyQty(id, value, syncInput);
        updateTotals();
    };

    const formatDigitsInput = (input, maxDigits) => {
        const caret = input.selectionStart ?? input.value.length;
        const digitsBeforeCaret = input.value.slice(0, caret).replace(/\D/g, '').length;
        const digits = input.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
        const amount = Number(digits) || 0;

        input.value = digits ? formatNumber(amount) : '';

        let pos = 0, seen = 0;
        while (pos < input.value.length && seen < digitsBeforeCaret) {
            if (/\d/.test(input.value[pos])) seen++;
            pos++;
        }
        input.setSelectionRange(pos, pos);
        return amount;
    };

    const showExchange = (panel, { headline, fee, receive }) => {
        $(`${panel}-input-korean`).textContent = `(${headline})`;
        $(`${panel}-fee`).textContent = withRaw(fee);
        $(`${panel}-receive`).textContent = withRaw(receive);
        $(`${panel}-receive-raw`).textContent = String(receive);
    };

    const refreshBlackMoney = (amount) => {
        const receive = Math.floor(amount * BM_RECEIVE_PCT / 100);
        bm.input = amount;
        bm.receive = receive;
        showExchange('bm', { headline: formatMoneyComma(amount), fee: amount - receive, receive });
    };

    const refreshContract = (amount) => {
        contract.amount = amount;
        $('contract-korean').textContent = amount > 0 ? `(${formatMoney(amount)})` : '';
        $('contract-warn').hidden = !(amount > 0 && (amount < CONTRACT_MIN || amount > CONTRACT_MAX));
    };

    const resetAll = () => {
        items.forEach(i => applyQty(i.id, 0));
        $('bm-input').value = '';
        $('contract-input').value = '';
        refreshBlackMoney(0);
        refreshContract(0);
        updateTotals();
        toast('전체 수량이 초기화되었습니다.');
    };

    const init = () => {
        const app = $('items-container');
        if (!app) return;

        render();
        items.forEach(i => applyQty(i.id, 0));
        refreshBlackMoney(0);
        refreshContract(0);
        updateTotals();

        document.addEventListener('click', (e) => {
            const rawBtn = e.target.closest('.raw-copy-badge');
            if (rawBtn) {
                const val = rawBtn.dataset.raw;
                copyText(val).then(ok => toast(ok ? `${val} 복사됨` : '복사실패'));
                return;
            }

            const btn = e.target.closest('button');
            if (!btn) return;
            const { action, id } = btn.dataset;
            if (action) setQty(id, qty[id] + (action === 'inc' ? 1 : -1));
        });

        app.addEventListener('input', (e) => {
            const t = e.target;
            if (t.id === 'bm-input') {
                refreshBlackMoney(formatDigitsInput(t, MAX_BM_DIGITS));
                updateTotals();
            } else if (t.id === 'contract-input') {
                refreshContract(formatDigitsInput(t, MAX_CONTRACT_DIGITS));
                updateTotals();
            } else if (t.dataset.id) {
                setQty(t.dataset.id, t.value, false);
            }
        });

        app.addEventListener('change', (e) => {
            const id = e.target.dataset.id;
            if (id) e.target.value = qty[id];
        });

        app.addEventListener('keydown', (e) => {
            const input = e.target.closest('input[data-id]');
            if (!input || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            const id = input.dataset.id;
            setQty(id, qty[id] + (e.key === 'ArrowUp' ? 1 : -1));
        });

        $('btn-reset-all')?.addEventListener('click', resetAll);
    };

    document.addEventListener('DOMContentLoaded', init);
})();