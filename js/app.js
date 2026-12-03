(() => {
  'use strict';

  /* ==================== FUNÇÃO UNIVERSAL DE TOQUE IMEDIATO (bindTap) ==================== */
  function bindTap(el, handler) {
    if (!el || typeof handler !== 'function') return;
    let lastTrigger = 0;

    // O clique nativo atende toque, mouse e teclado após a liberação do controle.
    el.addEventListener('click', (e) => {
      if (el.disabled) return;
      const now = Date.now();
      if (now - lastTrigger < 320) return;
      lastTrigger = now;
      handler(e);
    });
  }

  /* ==================== SOM DE BIP NATIVO (WEB AUDIO API) ==================== */
  let audioCtx = null;
  function playBeep(isError = false) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      audioCtx = audioCtx || new AudioCtx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      // Sucesso: "ding-dong" agudo e claro (2 notas). Erro: 2 buzinas graves.
      const notes = isError ? [[220, 0, .2], [220, .26, .2]] : [[1175, 0, .13], [1568, .14, .22]];
      notes.forEach(([f, t, d]) => {
        const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
        const t0 = audioCtx.currentTime + t;
        osc.type = isError ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(isError ? .12 : .22, t0);
        gain.gain.exponentialRampToValueAtTime(.001, t0 + d);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(t0); osc.stop(t0 + d + .02);
      });
      if (navigator.vibrate) navigator.vibrate(isError ? [90, 60, 90] : 60);
    } catch (e) {}
  }

  /* ==================== CATÁLOGO PADRÃO & PERSISTÊNCIA ==================== */
  const KEY_CATALOG = 'fsj_ihc_catalog_v4';
  const KEY_QUEUE = 'fsj_ihc_offline_queue_v4';

  const INITIAL_CATALOG = [
    { code: '7891000200101', icon: '💊', name: 'Dipirona 500mg', price: 8.90, isMed: true, hasRx: false },
    { code: '7891000200102', icon: '🧴', name: 'Protetor Solar FPS 50', price: 49.90, isMed: false, hasRx: false },
    { code: '7891000200103', icon: '📋', name: 'Amoxicilina 500mg', price: 32.50, isMed: true, hasRx: true },
    { code: '7891000200104', icon: '🍊', name: 'Vitamina C 1g', price: 19.90, isMed: true, hasRx: false },
    { code: '7891000200105', icon: '🩹', name: 'Dorflex 10 comprimidos', price: 14.50, isMed: true, hasRx: false }
  ];

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return fallback;
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  /* ==================== ESTADO DA APLICAÇÃO ==================== */
  const state = {
    catalog: loadJson(KEY_CATALOG, [...INITIAL_CATALOG]),
    offlineQueue: loadJson(KEY_QUEUE, []),
    cart: [],
    cpf: '',
    pbmActive: false,
    paymentMethod: '',   /* nenhuma forma escolhida até a pessoa tocar numa opção */
    payments: [],
    payCents: 0,
    payTyping: false,
    lastPayParts: 0,
    vaBrand: 'Alelo',
    device: 'totem',
    a11y: false,
    reach: false,
    voice: false,
    guide: true,
    lastAdded: null,
    offline: false,
    officialT1T4: true,
    scanCountSession: 0,
    t2FailTriggered: false,
    catalogCursor: 0,
    taps: 0,
    realErrors: 0,
    susScores: new Array(10).fill(0),
    tasks: {
      T1: { title: 'T1 — Registrar dois produtos', sec: 0, running: false, status: 'Pendente' },
      T2: { title: 'T2 — Terceiro produto (falha simulada)', sec: 0, running: false, status: 'Pendente' },
      T3: { title: 'T3 — Retirar um produto', sec: 0, running: false, status: 'Pendente' },
      T4: { title: 'T4 — Conferir e finalizar', sec: 0, running: false, status: 'Pendente' }
    }
  };

  /* ==================== REFERÊNCIAS DOM ==================== */
  const appShell = document.getElementById('appShell');
  const screenInicio = document.getElementById('screenInicio');
  const modeBadge = document.getElementById('modeBadge');
  const netBadge = document.getElementById('netBadge');
  const scanAlertBox = document.getElementById('scanAlertBox');
  const cartListContainer = document.getElementById('cartListContainer');
  const shelfItemsList = document.getElementById('shelfItemsList');

  /* ==================== HELPERS ==================== */
  function formatBRL(v) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function speakText(msg) {
    if (!state.voice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg);
      u.lang = 'pt-BR';
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  // Orientação falada curta ("Passe o próximo produto"), independente da leitura por voz completa
  function speakGuide(msg) {
    if (!state.guide || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg);
      u.lang = 'pt-BR'; u.rate = 1.05;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  let ssTimer = null;
  function setScanStatus(kind, icon, title, sub) {
    const box = document.getElementById('scanStatus');
    box.className = 'scan-status ' + kind;
    document.getElementById('ssIcon').textContent = icon;
    document.getElementById('ssTitle').textContent = title;
    document.getElementById('ssSub').textContent = sub || '';
  }
  function flashReader(kind) {
    const el = document.getElementById('btnBiparProduto');
    el.classList.remove('flash-ok', 'flash-err');
    void el.offsetWidth;
    el.classList.add(kind);
  }
  function showScanSuccess(p, qty) {
    setScanStatus('ok', '✅', 'Produto registrado!', `${p.name} · ${formatBRL(p.price)}${qty > 1 ? ' · ' + qty + ' unidades' : ''}`);
    flashReader('flash-ok');
    clearTimeout(ssTimer);
    ssTimer = setTimeout(() => setScanStatus('idle', '👉', 'Passe o próximo produto', 'Ou toque em CONFERIR COMPRA para finalizar'), 2800);
  }
  function showScanFail() {
    clearTimeout(ssTimer);
    setScanStatus('err', '⚠️', 'Não foi possível ler o produto', 'Aproxime o código de barras e tente de novo');
    flashReader('flash-err');
  }

  function validateCPF(str) {
    const clean = str.replace(/\D/g, '');
    if (clean.length !== 11 || /^(\d)\1{10}$/.test(clean)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += parseInt(clean.charAt(i), 10) * (10 - i);
    let rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(clean.charAt(9), 10)) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += parseInt(clean.charAt(i), 10) * (11 - i);
    rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    return rev === parseInt(clean.charAt(10), 10);
  }

  function getTotals() {
    let subtotal = 0;
    let discount = 0;
    let units = 0;
    let hasRx = false;

    state.cart.forEach(item => {
      const line = item.price * item.qty;
      subtotal += line;
      units += item.qty;
      if (item.hasRx) hasRx = true;
      if (state.pbmActive && item.isMed) discount += line * 0.15;
    });

    return {
      units,
      subtotal,
      discount,
      hasRx,
      total: Math.max(0, subtotal - discount)
    };
  }

  /* ==================== NAVEGAÇÃO 4 ETAPAS ==================== */
  function goToStep(step) {
    const views = {
      1: document.getElementById('viewProdutos'),
      2: document.getElementById('viewConferir'),
      3: document.getElementById('viewPagamento'),
      4: document.getElementById('viewConclusao')
    };

    Object.keys(views).forEach(k => {
      const n = Number(k);
      views[k].classList.toggle('active', n === step);
      const st = document.getElementById('step' + n);
      st.classList.remove('active', 'done');
      if (n < step) st.classList.add('done');
      if (n === step) st.classList.add('active');
    });

    const tb = document.getElementById('toastBox'); if (tb) tb.innerHTML = '';
    if (step === 2) renderStep2Conferir();
    if (step === 3) renderStep3Pagamento();
    if (step === 4) renderStep4Conclusao();
  }

  /* ==================== ETAPA 1: PRODUTOS & BIPAGEM ==================== */
  function renderShelf() {
    shelfItemsList.innerHTML = '';
    state.catalog.forEach(prod => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'shelf-chip';
      chip.innerHTML = `<span>${prod.icon || '📦'} ${prod.name}</span><strong>${formatBRL(prod.price)}</strong>`;
      bindTap(chip, () => attemptScanProduct(prod));
      shelfItemsList.appendChild(chip);
    });
  }

  function renderCart() {
    const t = getTotals();
    document.getElementById('totalUnits').textContent = t.units;
    document.getElementById('totalAmount').textContent = formatBRL(t.subtotal);
    document.getElementById('btnConferirCompra').disabled = state.cart.length === 0;

    if (state.cart.length === 0) {
      clearTimeout(ssTimer);
      setScanStatus('idle', '👉', 'Passe o primeiro produto no leitor', 'Aproxime o código de barras do leitor');
      cartListContainer.innerHTML = `
        <div class="empty-cart-box">
          Nenhum produto adicionado ainda.<br>
          Toque em <strong>"Passar próximo produto"</strong>.
        </div>`;
      return;
    }

    cartListContainer.innerHTML = '';
    state.cart.forEach((item, idx) => {
      const card = document.createElement('div');
      const isNew = state.lastAdded === item.code;
      card.className = 'prod-card' + (isNew ? ' just-added' : '');
      card.innerHTML = `
        <div class="prod-left">
          <span class="prod-icon">${item.icon || '📦'}</span>
          <div class="prod-info">
            <div class="prod-name">${item.name}</div>
            <div class="prod-meta">
              <span>EAN ${item.code}</span>
              <span>·</span>
              <span class="prod-price-tag">${formatBRL(item.price)}</span>
              ${isNew ? '<span class="chip-new">✔ ' + (item.qty > 1 ? '+1' : 'Novo') + '</span>' : ''}
            </div>
          </div>
        </div>
        <div class="prod-right">
          <span class="qty-val qty-static${isNew ? ' bump' : ''}" aria-label="Quantidade: ${item.qty}">Qtd. ${item.qty}</span>
          <button type="button" class="btn-remove-item" aria-label="Excluir ${item.name} do carrinho">Excluir</button>
        </div>
      `;

      bindTap(card.querySelector('.btn-remove-item'), () => {
        removeCartItem(idx);
      });

      cartListContainer.appendChild(card);
      if (isNew) setTimeout(() => card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
    });
    state.lastAdded = null;
  }

  function removeCartItem(index) {
    const removed = state.cart[index];
    if (!removed) return;
    state.cart.splice(index, 1);
    scanAlertBox.classList.remove('visible');
    renderCart();
    speakText(`${removed.name} retirado. Novo total ${formatBRL(getTotals().subtotal)}.`);
    showToast(`${removed.name} excluído do carrinho.`, 'info', {
      silent: true,
      action: { label: 'Desfazer', fn: () => {
        state.cart.splice(Math.min(index, state.cart.length), 0, removed);
        renderCart();
        showToast(`${removed.name} voltou ao carrinho.`, 'ok');
      } }
    });
  }

  function attemptScanProduct(chosenProduct = null) {
    state.scanCountSession += 1;

    // Regra Roteiro Oficial T1-T4: dispara falha simulada automaticamente apenas na 3ª tentativa
    if (state.officialT1T4 && !state.t2FailTriggered && state.scanCountSession === 3) {
      state.t2FailTriggered = true;
      playBeep(true);
      updateEvalLabels();
      scanAlertBox.classList.add('visible');
      showScanFail();
      if (state.voice) speakText('Falha na leitura do código de barras. Tente aproximar novamente.'); else speakGuide('Não consegui ler. Tente de novo.');
      return;
    }

    scanAlertBox.classList.remove('visible');
    playBeep(false);

    const product = chosenProduct || state.catalog[state.catalogCursor % state.catalog.length];
    if (!chosenProduct) state.catalogCursor += 1;

    const existing = state.cart.find(p => p.code === product.code);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({ ...product, qty: 1 });
    }

    state.lastAdded = product.code;
    renderCart();
    const nowQty = state.cart.find(p => p.code === product.code).qty;
    showScanSuccess(product, nowQty);
    if (state.voice) speakText(`${product.name}, ${formatBRL(product.price)}. Passe o próximo produto.`);
    else speakGuide('Produto registrado. Passe o próximo produto.');
  }

  /* ==================== ETAPA 2: CONFERIR ==================== */
  function renderStep2Conferir() {
    const t = getTotals();

    const list = document.getElementById('reviewItemsList');
    list.innerHTML = '';

    state.cart.forEach(item => {
      const orig = item.price * item.qty;
      const discounted = state.pbmActive && item.isMed;
      const finalVal = discounted ? orig * 0.85 : orig;

      const row = document.createElement('div');
      row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding-bottom:6px; border-bottom:1px solid #E2E8F0;';
      row.innerHTML = `
        <div>
          <div style="font-weight:800; font-size:clamp(14px, 1.7cqw, 22px);">${item.icon || '📦'} ${item.qty}× ${item.name}</div>
          ${discounted ? '<span style="font-size:12px; color:var(--verde); font-weight:800;">15% OFF Clube São João / PBM</span>' : ''}
          
        </div>
        <div style="text-align:right; font-size:clamp(15px, 1.8cqw, 23px);">
          ${discounted ? `<span class="price-old">${formatBRL(orig)}</span>` : ''}
          <span class="${discounted ? 'price-new' : ''}" style="font-weight:900;">${formatBRL(finalVal)}</span>
        </div>
      `;
      list.appendChild(row);
    });

    const pbmBanner = document.getElementById('pbmSavingsBanner');
    if (state.pbmActive) {
      pbmBanner.classList.add('visible');
      document.getElementById('pbmSavingsVal').textContent = formatBRL(t.discount);
    } else {
      pbmBanner.classList.remove('visible');
    }

    document.getElementById('reviewTotalVal').textContent = formatBRL(t.total);
  }

  /* ==================== ETAPA 3: PAGAMENTO ==================== */
  function totalCents() { return Math.round(getTotals().total * 100); }
  function paidCents() { return state.payments.reduce((sum, p) => sum + p.cents, 0); }
  function remainingCents() { return Math.max(0, totalCents() - paidCents()); }
  function resetPayMethod() {
    state.paymentMethod = '';
    document.querySelectorAll('.pay-option-btn').forEach(b => b.classList.remove('selected'));
  }
  function payMethodLabel(m) {
    return m === 'Vale-Alimentação' ? `Vale-Alimentação (${state.vaBrand})` : m;
  }

  function renderStep3Pagamento() {
    const t = getTotals();
    const rem = remainingCents();
    const hasPaid = state.payments.length > 0;

    document.getElementById('payTotalVal').textContent = formatBRL(t.total);
    document.getElementById('payPaidRow').style.display = hasPaid ? 'flex' : 'none';
    document.getElementById('payRemainRow').style.display = hasPaid ? 'flex' : 'none';
    document.getElementById('payPaidVal').textContent = formatBRL(paidCents() / 100);
    document.getElementById('payRemainVal').textContent = formatBRL(rem / 100);
    document.getElementById('btnVoltarConferir').style.display = hasPaid ? 'none' : '';

    if (!state.payTyping || state.payCents > rem) state.payCents = rem;

    const list = document.getElementById('payPaidList');
    list.classList.toggle('visible', hasPaid);
    list.innerHTML = state.payments.map(p =>
      `<div><span>✔ ${p.label}</span><span>${formatBRL(p.cents / 100)}</span></div>`
    ).join('');

    updatePaySimPreview();
  }

  function updatePayAmountUI() {
    const rem = remainingCents();
    const c = state.payCents;
    const display = document.getElementById('payAmountDisplay');
    const hint = document.getElementById('payAmountHint');
    const btn = document.getElementById('btnFinalizarPagamento');
    const card = document.getElementById('payAmountCard');

    if (!state.paymentMethod) {
      card.classList.add('locked');
      setKeypadOpen(false);
      display.textContent = formatBRL(rem / 100);
      display.classList.remove('invalid');
      hint.classList.remove('err');
      hint.textContent = 'Escolha a forma de pagamento acima para liberar.';
      btn.disabled = true;
      btn.textContent = 'ESCOLHA A FORMA DE PAGAMENTO';
      return;
    }
    card.classList.remove('locked');

    let err = '';
    if (c <= 0) err = 'Digite um valor maior que zero.';
    else if (c > rem) err = `O valor não pode passar do que falta pagar (${formatBRL(rem / 100)}).`;
    else if (state.paymentMethod === 'Vale-Alimentação' && c > vaLeftCents()) {
      const left = vaLeftCents();
      err = left > 0
        ? `O Vale-Alimentação não paga medicamentos: no máximo ${formatBRL(left / 100)} nesta compra.`
        : 'O Vale-Alimentação não cobre medicamentos e não há outros itens para pagar com ele.';
    }

    display.textContent = formatBRL(c / 100);
    display.classList.toggle('invalid', !!err);
    hint.classList.toggle('err', !!err);

    if (err) {
      hint.textContent = err;
    } else if (c < rem) {
      hint.textContent = `Depois deste pagamento ainda faltarão ${formatBRL((rem - c) / 100)}.`;
    } else if (state.payments.length > 0) {
      hint.textContent = 'Este valor quita o restante da compra.';
    } else {
      hint.textContent = 'Valor total da compra. Toque em "Alterar valor" para pagar em mais de uma forma.';
    }

    btn.disabled = !!err;
    btn.textContent = (!err && c < rem) ? `AVANÇAR · ${formatBRL(c / 100)}` : 'AVANÇAR';
  }

  function pressPayKey(k) {
    if (k === 'back') {
      state.payCents = Math.floor(state.payCents / 10);
      state.payTyping = true;
    } else if (k === 'all') {
      state.payCents = remainingCents();
      state.payTyping = false;
    } else {
      const mult = k === '00' ? 100 : 10;
      const add = k === '00' ? 0 : Number(k);
      const base = state.payTyping ? state.payCents : 0;
      const next = base * mult + add;
      if (next <= 99999999) {
        state.payCents = next;
        state.payTyping = true;
      }
    }
    updatePayAmountUI();
  }

  function setKeypadOpen(open) {
    document.getElementById('payKeypad').classList.toggle('open', open);
    document.getElementById('btnToggleKeypad').textContent = open ? 'Fechar teclado' : 'Alterar valor';
  }

  function updatePaySimPreview() {
    const box = document.getElementById('paySimBox');
    const btnMainPay = document.getElementById('btnFinalizarPagamento');
    const m = state.paymentMethod;

    box.classList.toggle('pay-choose', !m);
    box.style.display = '';
    if (!m) {
      box.innerHTML = `
        <div style="font-size:clamp(30px, 3.5cqw, 44px); margin-bottom:4px;">👆</div>
        <strong style="display:block; font-size:clamp(14px, 1.7cqw, 21px);">Toque em uma forma de pagamento para continuar</strong>
        <p style="margin:4px 0 0 0; font-size:clamp(12.5px, 1.5cqw, 19px); color:var(--texto-sec);">O pagamento só é liberado depois que você escolher.</p>
      `;
    } else if (m === 'Vale-Alimentação') {
      const brands = ['Alelo', 'Pluxee', 'Ticket', 'VR'];
      box.innerHTML = `
        <strong style="display:block; font-size:clamp(14px, 1.7cqw, 21px);">Selecione a bandeira do seu Vale-Alimentação</strong>
        <div class="va-brands-grid">
          ${brands.map(b => `<button type="button" class="va-brand-chip ${state.vaBrand === b ? 'selected' : ''}" data-va-brand="${b}">${b}</button>`).join('')}
        </div>
        <p style="margin:8px 0 0 0; font-size:clamp(12.5px, 1.5cqw, 19px); font-weight:800; color:var(--azul);">Cobre até ${formatBRL(vaLeftCents() / 100)} desta compra (medicamentos não entram).</p>
      `;
      box.querySelectorAll('.va-brand-chip').forEach(chip => {
        bindTap(chip, () => {
          state.vaBrand = chip.dataset.vaBrand;
          updatePaySimPreview();
        });
      });
    } else {
      /* Pix e cartão: nada a mostrar aqui — as instruções / QR Code aparecem no pop-up ao avançar */
      box.innerHTML = '';
      box.style.display = 'none';
    }

    updatePayAmountUI();
  }

  /* ==================== ETAPA 4: CONCLUSÃO ==================== */
  function renderStep4Conclusao() {
    const t = getTotals();
    const now = new Date();
    const code = 'SJ-' + Math.floor(100000 + Math.random() * 900000);


    if (state.offline) {
      state.offlineQueue.push({ code, total: t.total, time: now.toISOString() });
      saveJson(KEY_QUEUE, state.offlineQueue);
      updateNetUI();
    }

    const itemsStr = state.cart.map(i => {
      const v = (state.pbmActive && i.isMed) ? i.price * i.qty * 0.85 : i.price * i.qty;
      return `${i.qty}x ${i.name} .... ${formatBRL(v)}`;
    }).join('<br>');

    const devName = state.device === 'totem' ? 'Totem Autoatendimento' : state.device === 'tablet' ? 'Tablet' : 'Atendimento Móvel';
    const paymentDisplay = state.payments.length
      ? state.payments.map(p => p.label).join(' e ')
      : payMethodLabel(state.paymentMethod);
    const paymentHtml = state.payments.length > 1
      ? 'Formas de pagamento:<br>' + state.payments.map(p => `&nbsp;&nbsp;${p.label} .... ${formatBRL(p.cents / 100)}`).join('<br>')
      : `Forma: ${paymentDisplay}`;

    document.getElementById('receiptBox').innerHTML = `
      <strong>FARMÁCIAS SÃO JOÃO</strong><br>
      Comprovante Simulado: ${code} · ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}<br>
      Canal: ${devName}<br>
      ${state.cpf ? `CPF Clube: ${state.cpf}<br>` : ''}
      ----------------------------------<br>
      ${itemsStr}<br>
      ----------------------------------<br>
      Subtotal: ${formatBRL(t.subtotal)}<br>
      ${t.discount > 0 ? `Desconto Clube São João (15%): -${formatBRL(t.discount)}<br>` : ''}
      <strong>TOTAL PAGO: ${formatBRL(t.total)}</strong><br>
      ${paymentHtml}<br>
      Nº de formas de pagamento: ${Math.max(1, state.payments.length)}<br>
      Rede: ${state.offline ? 'Offline (Salvo em cache local)' : 'Online (Sincronizado)'}
    `;

    speakText(`Compra finalizada com ${paymentDisplay} no valor de ${formatBRL(t.total)}. Obrigado!`);
    startRatingTimer();
  }

  /* ==================== PAINEL DO AVALIADOR: CRONÔMETRO & SUS ==================== */
  setInterval(() => {
    let changed = false;
    Object.keys(state.tasks).forEach(k => {
      if (state.tasks[k].running) {
        state.tasks[k].sec += 1;
        changed = true;
      }
    });
    if (changed) renderTasksUI();
  }, 1000);

  function renderTasksUI() {
    const container = document.getElementById('tasksContainer');
    container.innerHTML = '';

    Object.keys(state.tasks).forEach(k => {
      const t = state.tasks[k];
      const over = t.sec > 90;
      const box = document.createElement('div');
      box.className = 'task-box';
      box.innerHTML = `
        <div class="task-head">
          <strong style="font-size:12px;">${t.title}</strong>
          <span class="time-pill ${over ? 'warn' : ''}">${t.sec}s / 90s · ${t.status}</span>
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
          <button type="button" class="mini-btn go" data-a="toggle">${t.running ? '⏸ Pausar' : '▶ Iniciar'}</button>
          <button type="button" class="mini-btn ok" data-a="done">✓ Concluir</button>
          <button type="button" class="mini-btn" data-a="reset">↺ Zerar</button>
        </div>
      `;

      bindTap(box.querySelector('[data-a="toggle"]'), () => {
        if (!t.running) {
          Object.keys(state.tasks).forEach(key => { state.tasks[key].running = false; });
          t.status = 'Em andamento';
        }
        t.running = !t.running;
        renderTasksUI();
      });

      bindTap(box.querySelector('[data-a="done"]'), () => {
        t.running = false;
        t.status = 'Concluída';
        renderTasksUI();
      });

      bindTap(box.querySelector('[data-a="reset"]'), () => {
        t.running = false;
        t.sec = 0;
        t.status = 'Pendente';
        renderTasksUI();
      });

      container.appendChild(box);
    });
  }

  const SUS_QUESTIONS = [
    '1. Eu usaria este sistema com frequência.',
    '2. Achei o sistema desnecessariamente complexo.',
    '3. Achei o sistema fácil de usar.',
    '4. Precisaria de ajuda técnica para usar este sistema.',
    '5. As várias funções do sistema estão bem integradas.',
    '6. Achei que havia muita inconsistência no sistema.',
    '7. A maioria das pessoas aprenderia a usar rapidamente.',
    '8. Achei o sistema muito confuso de usar.',
    '9. Senti-me muito confiante usando o sistema.',
    '10. Precisei aprender muitas coisas antes de conseguir usar.'
  ];

  function renderSusUI() {
    const container = document.getElementById('susListContainer');
    container.innerHTML = '';

    SUS_QUESTIONS.forEach((q, idx) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:6px; background:#FFFFFF; padding:6px 8px; border-radius:8px; border:1px solid var(--borda); font-size:11px;';
      row.innerHTML = `
        <span style="flex:1; font-weight:600;">${q}</span>
        <div style="display:flex; gap:3px; flex-shrink:0;">
          ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="mini-btn ${state.susScores[idx] === n ? 'ok' : ''}" data-val="${n}" style="padding:4px 7px;">${n}</button>`).join('')}
        </div>
      `;

      row.querySelectorAll('button').forEach(btn => {
        bindTap(btn, () => {
          state.susScores[idx] = Number(btn.dataset.val);
          renderSusUI();
          updateSusBadge();
        });
      });

      container.appendChild(row);
    });
  }

  function updateSusBadge() {
    const badge = document.getElementById('susResultBadge');
    if (state.susScores.some(v => v === 0)) {
      badge.textContent = 'SUS: Preencha 10 itens';
      return;
    }
    let total = 0;
    state.susScores.forEach((val, i) => {
      total += (i % 2 === 0) ? (val - 1) : (5 - val);
    });
    badge.textContent = `SUS: ${(total * 2.5).toFixed(1)} / 100`;
  }

  function updateEvalLabels() {
    document.getElementById('lblTaps').textContent = state.taps;
    document.getElementById('lblRealErrors').textContent = state.realErrors;
    document.getElementById('lblPayParts').textContent = state.lastPayParts || 0;
    document.getElementById('lblT2Status').textContent =
      !state.officialT1T4 ? 'Desligada' : state.t2FailTriggered ? 'Executada' : 'Armada (3º bip)';
  }

  function updateNetUI() {
    netBadge.textContent = state.offline ? '📡 Offline · Cache local' : '● Online';
    netBadge.classList.toggle('offline', state.offline);
    document.getElementById('offlineQueueText').textContent =
      `Status: ${state.offline ? 'Offline' : 'Online'} · Fila local pendente: ${state.offlineQueue.length} venda(s).`;
  }

  /* ==================== AVALIAÇÃO APÓS A COMPRA ==================== */
  const RATING_MS = 8000;     // sem avaliar, volta sozinho para o início após 8 s
  const KEY_RATINGS = 'sj_ratings';
  let ratingTimer = null, ratingLocked = false;

  function loadRatings() {
    try { const l = JSON.parse(localStorage.getItem(KEY_RATINGS) || '[]'); return Array.isArray(l) ? l : []; }
    catch (e) { return []; }
  }

  function renderRatingsUI() {
    const box = document.getElementById('ratingsSummary');
    if (!box) return;
    const list = loadRatings();
    if (!list.length) { box.innerHTML = '<span style="color:var(--texto-sec);">Nenhuma avaliação ainda.</span>'; return; }
    const total = list.length;
    const avg = list.reduce((a, r) => a + r.stars, 0) / total;
    const dist = [5, 4, 3, 2, 1].map(n => {
      const c = list.filter(r => r.stars === n).length;
      const pct = Math.round(c / total * 100);
      return `<div style="display:flex;align-items:center;gap:6px;margin-top:3px;">
        <span style="width:28px;font-weight:800;">${n}★</span>
        <div style="flex:1;height:8px;background:var(--borda);border-radius:99px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:#F59E0B;"></div></div>
        <span style="width:30px;text-align:right;">${c}</span></div>`;
    }).join('');
    const last = list.slice(-5).reverse().map(r =>
      `${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)} · ${new Date(r.time).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
    ).join('<br>');
    box.innerHTML = `<div style="font-size:15px;font-weight:900;">Média: ${avg.toFixed(1).replace('.', ',')} ★ <span style="font-weight:600;font-size:12px;">(${total} avaliação${total > 1 ? 'ões' : ''})</span></div>
      ${dist}
      <div style="margin-top:8px;font-weight:800;">Últimas:</div>
      <div style="color:#B45309;">${last}</div>`;
  }

  function stopRatingTimer() {
    clearTimeout(ratingTimer); ratingTimer = null;
    clearTimeout(sendTimeout);
    const bar = document.getElementById('ratingBar');
    if (bar) bar.classList.remove('run');
  }

  const RATING_PICK_MS = 6000; // depois de escolher, envia sozinho em 6 s (pode trocar a nota antes)
  let ratingPick = 0, sendTimeout = null;
  const HINT_DEFAULT = 'Escolha de 1 a 5 estrelas. Você pode mudar antes de enviar.';

  function paintStars(n) {
    document.querySelectorAll('.rating-star').forEach(s => s.classList.toggle('on', Number(s.dataset.star) <= n));
  }

  function runRatingBar(ms) {
    const bar = document.getElementById('ratingBar');
    bar.classList.remove('run');
    bar.style.setProperty('--rating-ms', ms + 'ms');
    void bar.offsetWidth; // reinicia a animação
    bar.classList.add('run');
  }

  function startRatingTimer() {
    stopRatingTimer();
    ratingLocked = false; ratingPick = 0;
    paintStars(0);
    document.querySelector('.rating-hint').textContent = HINT_DEFAULT;
    document.getElementById('btnSendRating').hidden = true;
    runRatingBar(RATING_MS);
    ratingTimer = setTimeout(() => { stopRatingTimer(); resetForNextParticipant(); }, RATING_MS);
  }

  function sendRating() {
    if (ratingLocked || !ratingPick) return;
    ratingLocked = true;
    stopRatingTimer();
    const n = ratingPick;
    document.getElementById('btnSendRating').hidden = true;
    document.querySelector('.rating-hint').textContent = 'Obrigado! Sua nota: ' + n + (n === 1 ? ' estrela' : ' estrelas');
    const list = loadRatings();
    list.push({ stars: n, time: new Date().toISOString() });
    try { localStorage.setItem(KEY_RATINGS, JSON.stringify(list)); } catch (e) {}
    renderRatingsUI();
    sendTimeout = setTimeout(() => {
      ratingLocked = false;
      resetForNextParticipant();
      showToast('Obrigado pela avaliação!', 'ok');
    }, 900);
  }

  document.querySelectorAll('.rating-star').forEach(btn => {
    bindTap(btn, () => {
      if (ratingLocked) return;
      ratingPick = Number(btn.dataset.star);
      paintStars(ratingPick);
      document.querySelector('.rating-hint').textContent = 'Sua nota: ' + ratingPick + (ratingPick === 1 ? ' estrela' : ' estrelas') + '. Toque em ENVIAR ou escolha outra.';
      document.getElementById('btnSendRating').hidden = false;
      // reinicia a contagem: se a pessoa não tocar em ENVIAR, a nota é enviada sozinha
      clearTimeout(ratingTimer);
      runRatingBar(RATING_PICK_MS);
      ratingTimer = setTimeout(sendRating, RATING_PICK_MS);
    });
  });
  bindTap(document.getElementById('btnSendRating'), sendRating);

  /* ==================== RESET COMPLETO (PRÓXIMO PARTICIPANTE) ==================== */
  function resetForNextParticipant() {
    stopRatingTimer();
    state.cart = [];
    state.payments = [];
    state.lastPayParts = 0;
    state.payCents = 0;
    state.payTyping = false;
    resetPayMethod();
    setKeypadOpen(false);
    clearTimeout(procTimer);
    stopIdleCount();
    closeDialog();
    document.getElementById('cpfKeypad').classList.remove('open');
    state.cpf = '';
    state.pbmActive = false;
    state.scanCountSession = 0;
    state.t2FailTriggered = false;
    state.catalogCursor = 0;
    state.taps = 0;
    state.realErrors = 0;
    state.susScores = new Array(10).fill(0);

    Object.keys(state.tasks).forEach(k => {
      state.tasks[k].sec = 0;
      state.tasks[k].running = false;
      state.tasks[k].status = 'Pendente';
    });

    document.getElementById('inputCpf').value = '';
    document.getElementById('pbmSavingsBanner').classList.remove('visible');
    scanAlertBox.classList.remove('visible');

    renderCart();
    renderTasksUI();
    renderSusUI();
    updateSusBadge();
    updateEvalLabels();
    goToStep(1);
    screenInicio.classList.remove('hidden');
  }

  /* ==================== AVISOS, DIÁLOGOS E INATIVIDADE ==================== */
  const IDLE_MS = 15000;      // tempo sem toque até perguntar "ainda está aí?"
  const IDLE_COUNT = 15;      // segundos de contagem até encerrar sozinho
  let dlgOpen = false, idleDialogOpen = false, lastActivity = Date.now();
  let countTimer = null, procTimer = null;
  const dlgEl = document.getElementById('modalDialog');

  function closeDialog() { dlgEl.classList.remove('open'); dlgOpen = false; }

  function showDialog({ icon, title, text, buttons, speak, spin, html }) {
    const ic = document.getElementById('dlgIcon');
    ic.textContent = icon;
    ic.classList.toggle('spin', !!spin);
    document.getElementById('dlgTitle').textContent = title;
    document.getElementById('dlgText').textContent = text;
    document.getElementById('dlgExtra').innerHTML = html || '';
    const box = document.getElementById('dlgBtns');
    box.innerHTML = '';
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = b.cls === 'primary' ? 'btn-primary-green' : 'btn-sec' + (b.cls === 'danger' ? ' danger' : '');
      el.textContent = b.label;
      bindTap(el, () => { closeDialog(); if (b.onClick) b.onClick(); });
      box.appendChild(el);
    });
    dlgEl.classList.add('open');
    dlgOpen = true;
    if (speak) speakText(speak);
  }

  function showToast(msg, kind = 'info', opts = {}) {
    const box = document.getElementById('toastBox');
    while (box.children.length >= 2) box.removeChild(box.firstChild);
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    const span = document.createElement('span');
    span.textContent = (kind === 'ok' ? '✅ ' : kind === 'err' ? '⚠️ ' : 'ℹ️ ') + msg;
    t.appendChild(span);
    let timer;
    const remove = () => { clearTimeout(timer); t.remove(); };
    if (opts.action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opts.action.label;
      bindTap(b, () => { remove(); opts.action.fn(); });
      t.appendChild(b);
    }
    box.appendChild(t);
    timer = setTimeout(remove, opts.action ? 7000 : 4500);
    if (!opts.silent) speakText(msg);
  }

  function kioskActive() {
    return screenInicio.classList.contains('hidden') && !document.getElementById('modalEvaluator').classList.contains('open');
  }

  function resetKiosk() {
    stopRatingTimer();
    state.cart = []; state.payments = []; state.payCents = 0; state.payTyping = false;
    state.cpf = ''; state.pbmActive = false;
    state.scanCountSession = 0; state.t2FailTriggered = false; state.catalogCursor = 0;
    document.getElementById('inputCpf').value = '';
    document.getElementById('cpfKeypad').classList.remove('open');
    document.getElementById('pbmSavingsBanner').classList.remove('visible');
    scanAlertBox.classList.remove('visible');
    resetPayMethod();
    setKeypadOpen(false);
    clearTimeout(procTimer);
    closeDialog();
    renderCart();
    updateEvalLabels();
    goToStep(1);
    screenInicio.classList.remove('hidden');
  }

  function stopIdleCount() { clearInterval(countTimer); countTimer = null; idleDialogOpen = false; }

  function askStillThere() {
    if (!kioskActive() || dlgOpen) return;
    let left = IDLE_COUNT;
    idleDialogOpen = true;
    const msg = n => `Sem toques há um tempo. A compra será encerrada em ${n}s.`;
    showDialog({
      icon: '⏳', title: 'Você ainda está aí?', text: msg(left),
      buttons: [
        { label: 'SIM, CONTINUAR', cls: 'primary', onClick: () => { stopIdleCount(); lastActivity = Date.now(); showToast('Tudo certo! Pode continuar sua compra.', 'ok'); } },
        { label: 'Encerrar compra', cls: 'sec', onClick: () => { stopIdleCount(); resetKiosk(); showToast('Compra encerrada.', 'info'); } }
      ],
      speak: `Você ainda está aí? A compra será encerrada em ${IDLE_COUNT} segundos.`
    });
    countTimer = setInterval(() => {
      left -= 1;
      document.getElementById('dlgText').textContent = msg(Math.max(left, 0));
      if (left <= 0) {
        stopIdleCount();
        resetKiosk();
        showToast('Compra encerrada por inatividade. Seus itens foram removidos.', 'info');
      }
    }, 1000);
  }

  ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach(ev =>
    document.addEventListener(ev, () => { if (!idleDialogOpen) lastActivity = Date.now(); }, { passive: true, capture: true })
  );
  setInterval(() => {
    if (!kioskActive() || (dlgOpen && !idleDialogOpen)) { lastActivity = Date.now(); return; }
    if (!idleDialogOpen && Date.now() - lastActivity >= IDLE_MS) askStillThere();
  }, 1000);

  /* ---- pagamento com espera e cancelamento ---- */
  function vaLeftCents() {
    let eligible = 0;
    state.cart.forEach(i => { if (!i.isMed) eligible += Math.round(i.price * i.qty * 100); });
    const used = state.payments.filter(p => p.method === 'Vale-Alimentação').reduce((a, p) => a + p.cents, 0);
    return Math.max(0, eligible - used);
  }

  const PIX_QR_SVG = `
    <svg viewBox="0 0 100 100" fill="#003399" role="img" aria-label="QR Code Pix simulado" style="width:min(46cqw, 260px); height:auto; border:3px solid var(--azul); border-radius:14px; padding:10px; background:#FFFFFF;">
      <rect x="8" y="8" width="26" height="26" fill="none" stroke="#003399" stroke-width="6"/>
      <rect x="15" y="15" width="12" height="12"/>
      <rect x="66" y="8" width="26" height="26" fill="none" stroke="#003399" stroke-width="6"/>
      <rect x="73" y="15" width="12" height="12"/>
      <rect x="8" y="66" width="26" height="26" fill="none" stroke="#003399" stroke-width="6"/>
      <rect x="15" y="73" width="12" height="12"/>
      <rect x="44" y="14" width="12" height="12"/><rect x="40" y="40" width="20" height="20"/>
      <rect x="68" y="44" width="18" height="10"/><rect x="46" y="70" width="16" height="18"/>
    </svg>`;

  function startPayment(c) {
    const method = state.paymentMethod;
    const label = payMethodLabel(method);
    const valor = formatBRL(c / 100);
    const offlineNotice = state.offline
      ? `<div style="padding:8px 12px; border-radius:10px; background:var(--amarelo-bg); border:1px solid var(--amarelo-borda); color:#92400E; font-size:clamp(13px,1.5cqw,19px); font-weight:800;">📡 Modo Offline: transação autorizada em contingência local.</div>`
      : '';

    let icon, title, text, extra;
    if (method.startsWith('Pix')) {
      icon = '💠';
      title = `Pague ${valor} com Pix`;
      text = 'Aponte a câmera do celular para o QR Code e confirme o pagamento no app do seu banco.';
      extra = PIX_QR_SVG + offlineNotice;
    } else if (method.startsWith('Cartão')) {
      icon = '💳';
      title = `Pague ${valor} no cartão`;
      text = 'Aproxime ou insira o cartão na maquininha e siga as instruções que aparecerem nela.';
      extra = offlineNotice;
    } else {
      icon = '🥗';
      title = `Pague ${valor} com Vale-Alimentação`;
      text = `Aproxime ou insira o cartão ${state.vaBrand} na maquininha e digite sua senha.`;
      extra = offlineNotice;
    }

    showDialog({
      icon, spin: false, title, text, html: extra,
      buttons: [
        { label: 'Cancelar este pagamento', cls: 'sec', onClick: () => { clearTimeout(procTimer); showToast('Pagamento cancelado. Nada foi cobrado.', 'info'); } }
      ],
      speak: `${title}. ${text}`
    });

    /* Para a apresentação: tocar na imagem (QR Code ou ícone) confirma o pagamento e avança — sem botão nem texto indicando isso */
    let done = false;
    const advance = () => {
      if (done) return;
      done = true;
      clearTimeout(procTimer);
      closeDialog();
      registerPayment(c, method, label);
    };
    const qr = document.querySelector('#dlgExtra svg');
    [qr, document.getElementById('dlgIcon')].forEach(el => { if (el) bindTap(el, advance); });
  }

  function registerPayment(c, method, label) {
    const rem = remainingCents();
    if (c <= 0 || c > rem) return;
    state.payments.push({ method, label, cents: c });
    state.lastPayParts = state.payments.length;
    updateEvalLabels();
    state.payTyping = false;
    if (c < rem) {
      const falta = remainingCents();
      state.payCents = falta;
      resetPayMethod();
      setKeypadOpen(false);
      renderStep3Pagamento();
      const sc = document.querySelector('#viewPagamento .scroll-content');
      if (sc) sc.scrollTop = 0;
      speakText(`Pagamento de ${formatBRL(c / 100)} aprovado. Falta pagar ${formatBRL(falta / 100)}. Escolha a próxima forma de pagamento.`);
      showToast(`${formatBRL(c / 100)} aprovado (${label}). Falta pagar ${formatBRL(falta / 100)}.`, 'ok', { silent: true });
    } else {
      showToast('Pagamento aprovado! Pegue seu comprovante.', 'ok', { silent: true });
      goToStep(4);
    }
  }

  /* ==================== VINCULAÇÃO DE EVENTOS ==================== */
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#modalEvaluator') && !e.target.closest('#btnSettings')) {
      state.taps += 1;
      updateEvalLabels();
    }
  }, { passive: true });

  // Tela Inicial Minimalista
  function handleWelcomeTap() {
    if (screenInicio.classList.contains('hidden')) return;
    screenInicio.classList.add('hidden');
    lastActivity = Date.now();
    setBrowserFullscreen(true);
    goToStep(1);
    speakText('Bem-vindo às Farmácias São João. Passe os produtos no leitor.');
  }
  bindTap(screenInicio, handleWelcomeTap);
  screenInicio.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') handleWelcomeTap();
  });

  // Barra Superior
  const btnGuide = document.getElementById('btnGuide');
  bindTap(btnGuide, () => {
    state.guide = !state.guide;
    btnGuide.classList.toggle('active', state.guide);
    btnGuide.setAttribute('aria-pressed', state.guide);
    if (state.guide) speakGuide('Orientação por voz ativada.'); else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  });

  const btnVoice = document.getElementById('btnVoice');
  bindTap(btnVoice, () => {
    state.voice = !state.voice;
    btnVoice.classList.toggle('active', state.voice);
    if (state.voice) speakText('Leitura por voz ativada.');
  });

  bindTap(document.getElementById('btnSettings'), () => {
    renderTasksUI();
    renderSusUI();
    updateSusBadge();
    updateEvalLabels();
    updateNetUI();
    renderRatingsUI();
    document.getElementById('modalEvaluator').classList.add('open');
  });

  // Etapa 1
  bindTap(document.getElementById('btnBiparProduto'), () => attemptScanProduct());
  bindTap(document.getElementById('btnRetryScan'), () => attemptScanProduct());
  bindTap(document.getElementById('btnToggleShelf'), () => {
    const drawer = document.getElementById('shelfDrawer');
    const open = drawer.classList.toggle('open');
    document.getElementById('shelfChevron').textContent = open ? '▲' : '▼';
  });

  bindTap(document.getElementById('btnConferirCompra'), () => goToStep(2));
  bindTap(document.getElementById('btnCancelarCompra'), () => {
    if (!state.cart.length) { resetForNextParticipant(); return; }
    showDialog({
      icon: '🛒', title: 'Cancelar a compra?',
      text: 'Todos os produtos do carrinho serão removidos.',
      buttons: [
        { label: 'Sim, cancelar compra', cls: 'danger', onClick: () => { resetForNextParticipant(); showToast('Compra cancelada.', 'info'); } },
        { label: 'Continuar comprando', cls: 'primary' }
      ],
      speak: 'Deseja cancelar a compra?'
    });
  });
  bindTap(document.getElementById('btnChamarAjuda'), () => {
    document.getElementById('modalAjuda').classList.add('open');
    speakText('Atendente chamado. Um colaborador já está a caminho.');
  });
  bindTap(document.getElementById('btnFecharAjuda'), () => document.getElementById('modalAjuda').classList.remove('open'));
  bindTap(document.getElementById('btnOkAjuda'), () => document.getElementById('modalAjuda').classList.remove('open'));

  // Etapa 2
  const inputCpf = document.getElementById('inputCpf');
  inputCpf.addEventListener('input', (e) => {
    let v = e.target.value.replace(/\D/g, '').slice(0, 11);
    v = v.replace(/(\d{3})(\d)/, '$1.$2');
    v = v.replace(/(\d{3})(\d)/, '$1.$2');
    v = v.replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    e.target.value = v;
  });

  function applyCpf() {
    if (validateCPF(inputCpf.value)) {
      state.cpf = inputCpf.value;
      state.pbmActive = true;
      renderStep2Conferir();
      speakText('CPF validado. Desconto de 15 por cento aplicado em medicamentos.');
      showToast('CPF validado! 15% de desconto aplicado nos medicamentos.', 'ok', { silent: true });
    } else {
      state.realErrors += 1;
      updateEvalLabels();
      state.pbmActive = false;
      renderStep2Conferir();
      showToast(inputCpf.value.replace(/\D/g, '').length < 11 ? 'CPF incompleto: digite os 11 números.' : 'CPF inválido. Confira os números e tente de novo.', 'err');
      inputCpf.style.borderColor = 'var(--vermelho)';
      setTimeout(() => { inputCpf.style.borderColor = 'var(--borda)'; }, 1800);
    }
  }

  bindTap(inputCpf, () => document.getElementById('cpfKeypad').classList.add('open'));
  document.querySelectorAll('[data-cpf]').forEach(k => bindTap(k, () => {
    const key = k.dataset.cpf;
    let d = inputCpf.value.replace(/\D/g, '');
    if (key === 'apply') { document.getElementById('cpfKeypad').classList.remove('open'); applyCpf(); return; }
    if (key === 'back') d = d.slice(0, -1);
    else if (key === 'clear') d = '';
    else if (d.length < 11) d += key;
    inputCpf.value = d;
    inputCpf.dispatchEvent(new Event('input'));
  }));
  bindTap(document.getElementById('btnAplicarCpf'), applyCpf);
  bindTap(document.getElementById('btnCpfDemo'), () => {
    inputCpf.value = '111.444.777-35';
    applyCpf();
  });

  bindTap(document.getElementById('btnIrPagamento'), () => {
    state.payments = [];
    state.payTyping = false;
    resetPayMethod();
    setKeypadOpen(false);
    goToStep(3);
  });
  bindTap(document.getElementById('btnVoltarProdutos'), () => goToStep(1));

  // Etapa 3
  document.querySelectorAll('.pay-option-btn').forEach(btn => {
    bindTap(btn, () => {
      document.querySelectorAll('.pay-option-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      state.paymentMethod = btn.dataset.pay;
      if (!state.payTyping) {
        const rem = remainingCents();
        state.payCents = state.paymentMethod === 'Vale-Alimentação' && vaLeftCents() > 0 ? Math.min(rem, vaLeftCents()) : rem;
      }
      updatePaySimPreview();
    });
  });

  bindTap(document.getElementById('btnToggleKeypad'), () => {
    setKeypadOpen(!document.getElementById('payKeypad').classList.contains('open'));
  });
  document.querySelectorAll('.pay-key').forEach(key => {
    bindTap(key, () => pressPayKey(key.dataset.key));
  });

  bindTap(document.getElementById('btnFinalizarPagamento'), () => {
    const rem = remainingCents();
    const c = state.payCents;
    if (!state.paymentMethod) { showToast('Escolha a forma de pagamento primeiro.', 'info'); return; }
    if (c <= 0 || c > rem) return;
    startPayment(c);
  });
  bindTap(document.getElementById('btnVoltarConferir'), () => goToStep(2));

  bindTap(document.getElementById('btnClearRatings'), () => {
    try { localStorage.removeItem(KEY_RATINGS); } catch (e) {}
    renderRatingsUI();
  });

  // Etapa 4
  bindTap(document.getElementById('btnNovaCompra'), resetForNextParticipant);

  // Painel do Avaliador
  function setDeviceMode(dev) {
    state.device = dev;
    document.body.classList.remove('device-totem', 'device-tablet', 'device-mobile');
    document.body.classList.add('device-' + dev);
    appShell.classList.remove('device-totem', 'device-tablet', 'device-mobile');
    appShell.classList.add('device-' + dev);

    const labels = {
      totem: '🖥️ Totem Autoatendimento',
      tablet: '📱 Tablet Autoatendimento',
      mobile: '👤 Atendimento móvel'
    };
    modeBadge.textContent = labels[dev];
    if (window.fitDeviceFrame) window.fitDeviceFrame();

    document.querySelectorAll('.dev-opt-btn[data-dev]').forEach(b => {
      b.classList.toggle('active', b.dataset.dev === dev);
    });
  }

  function setInterfaceScale(scaleVal) {
    appShell.style.setProperty('--ui-mult', scaleVal);
    document.querySelectorAll('.scale-opt-btn').forEach(b => {
      const selected = b.dataset.scale === scaleVal;
      b.classList.toggle('active', selected);
      b.setAttribute('aria-pressed', String(selected));
    });
  }

  document.querySelectorAll('.dev-opt-btn[data-dev]').forEach(btn => {
    bindTap(btn, () => {
      setBrowserFullscreen(true);
      setDeviceMode(btn.dataset.dev);
      document.getElementById('modalEvaluator').classList.remove('open');
      document.getElementById('btnSettings').focus({ preventScroll: true });
    });
  });

  document.querySelectorAll('.scale-opt-btn').forEach(btn => {
    bindTap(btn, () => setInterfaceScale(btn.dataset.scale));
  });

  const fullscreenButton = document.getElementById('btnFullscreen');
  const fullscreenStatus = document.getElementById('fullscreenStatus');
  let fullscreenNoticeTimer;

  function isBrowserFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  async function setBrowserFullscreen(enter) {
    clearTimeout(fullscreenNoticeTimer);
    fullscreenStatus.textContent = '';
    if (isBrowserFullscreen() === enter) return;
    const root = document.documentElement;
    try {
      if (enter) {
        if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
        else await root.webkitRequestFullscreen();
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else {
        await document.webkitExitFullscreen();
      }
    } catch {
      fullscreenStatus.textContent = 'Este navegador não permitiu alterar a tela cheia.';
      fullscreenNoticeTimer = setTimeout(() => { fullscreenStatus.textContent = ''; }, 4500);
    }
  }

  function updateFullscreenButton() {
    fullscreenButton.textContent = isBrowserFullscreen() ? '⛶ Sair da tela cheia' : '⛶ Tela Cheia (Fullscreen)';
  }
  document.addEventListener('fullscreenchange', updateFullscreenButton);
  document.addEventListener('webkitfullscreenchange', updateFullscreenButton);
  bindTap(fullscreenButton, () => {
    setBrowserFullscreen(!isBrowserFullscreen());
  });

  document.getElementById('chkOfficialT1T4').addEventListener('change', (e) => {
    state.officialT1T4 = e.target.checked;
    updateEvalLabels();
  });

  bindTap(document.getElementById('btnToggleNetwork'), () => {
    state.offline = !state.offline;
    if (!state.offline && state.offlineQueue.length > 0) {
      state.offlineQueue = [];
      saveJson(KEY_QUEUE, []);
    }
    updateNetUI();
  });

  bindTap(document.getElementById('btnNextParticipant'), () => {
    document.getElementById('modalEvaluator').classList.remove('open');
    resetForNextParticipant();
  });

  bindTap(document.getElementById('btnFecharEvaluator'), () => {
    document.getElementById('modalEvaluator').classList.remove('open');
  });

  bindTap(document.getElementById('btnAddCatalogProd'), () => {
    const code = document.getElementById('inpProdCode').value.trim();
    const name = document.getElementById('inpProdName').value.trim();
    const price = parseFloat(document.getElementById('inpProdPrice').value);
    const isMed = document.getElementById('chkProdMed').checked;

    if (!code || !name || isNaN(price) || price <= 0) return;

    const idx = state.catalog.findIndex(p => p.code === code);
    const item = { code, icon: isMed ? '💊' : '📦', name, price, isMed, hasRx: false };
    if (idx >= 0) {
      state.catalog[idx] = item;
    } else {
      state.catalog.unshift(item);
    }

    saveJson(KEY_CATALOG, state.catalog);
    renderShelf();

    document.getElementById('inpProdCode').value = '';
    document.getElementById('inpProdName').value = '';
    document.getElementById('inpProdPrice').value = '';
  });

  /* ==================== INICIALIZAÇÃO AUTOMÁTICA ==================== */
  const autoDevice = () => {
    const w = Math.min(window.innerWidth, window.innerHeight);
    return w <= 500 ? 'mobile' : w <= 900 ? 'tablet' : 'totem';
  };
  setDeviceMode(autoDevice());

  // Dica para iPhone/iPad (Safari não tem tela cheia por botão): adicionar à Tela de Início
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (isIOS && !isStandalone) {
    const tip = document.createElement('p');
    tip.textContent = 'Para tela cheia: toque em Compartilhar e depois em "Adicionar à Tela de Início".';
    tip.style.cssText = 'position:absolute;left:5%;right:5%;bottom:3%;margin:0;text-align:center;font-size:14px;font-weight:700;opacity:.85;color:#fff;pointer-events:none';
    screenInicio.appendChild(tip);
  }

  renderShelf();
  renderCart();
  renderTasksUI();
  renderSusUI();
  updateSusBadge();
  updateEvalLabels();
  updateNetUI();
})();
