/* =========================================================
   ومين الكشري — نظام الكاشير
   ========================================================= */
'use strict';

const STORE_KEY = 'wameen_pos_v1';
const TYPE_AR = { dine: 'صالة', takeaway: 'تيك أواي', delivery: 'دليفري' };

/* ===================== أدوات ===================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v == null ? 0 : v).replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const pad2 = (n) => String(n).padStart(2, '0');
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function money(n) {
  const v = r2(num(n));
  return v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
function fmtDate(ts) { const d = new Date(ts); return d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()); }
function fmtTime(ts) {
  const d = new Date(ts); let h = d.getHours();
  const ap = h < 12 ? 'ص' : 'م'; h = h % 12 || 12;
  return pad2(h) + ':' + pad2(d.getMinutes()) + ' ' + ap;
}
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function dayLabel(key) {
  const p = key.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return DAY_AR[d.getDay()] + ' ' + pad2(p[2]) + '/' + pad2(p[1]) + '/' + p[0];
}
function todayKey() { return dayKey(Date.now()); }

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ===================== الحالة ===================== */
let state = null;

function seedState() {
  return {
    v: 1,
    settings: {
      name: 'ومين الكشري',
      tagline: 'وزارة الطعم الشعبي',
      phone: '',
      address: '',
      currency: 'ج.م',
      servicePct: 0,
      deliveryFee: 0,
      counter: 1001
    },
    sections: MENU_DEFAULT.sections.map((s) => ({ ...s })),
    items: MENU_DEFAULT.items.map((i) => ({ ...i })),
    orders: [],
    draft: null
  };
}

function newDraft(type) {
  return {
    type: type || 'dine',
    table: '',
    name: '',
    phone: '',
    address: '',
    servicePct: num(state.settings.servicePct),
    delivery: 0,
    discount: 0,
    lines: []
  };
}

function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
  if (!raw) return seedState();
  try {
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.items) || !Array.isArray(s.sections)) return seedState();
    s.settings = Object.assign(seedState().settings, s.settings || {});
    s.orders = Array.isArray(s.orders) ? s.orders : [];
    if (!s.draft || !Array.isArray(s.draft.lines)) s.draft = newDraft();
    return s;
  } catch (e) {
    return seedState();
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  }, 80);
}
function saveNow() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
}

const draft = () => state.draft;
const itemById = (id) => state.items.find((i) => i.id === id);
const sectionById = (id) => state.sections.find((s) => s.id === id);
const currency = () => state.settings.currency || 'ج.م';
const moneyC = (n) => money(n) + ' ' + currency();

function totals() {
  const d = draft();
  const sub = r2(d.lines.reduce((a, l) => a + l.price * l.qty, 0));
  const svc = r2(sub * num(d.servicePct) / 100);
  const del = r2(num(d.delivery));
  const dis = r2(num(d.discount));
  const net = r2(Math.max(0, sub + svc + del - dis));
  return { sub, svc, del, dis, net };
}

/* ===================== المنيو ===================== */
function draftQty(itemId, vi) {
  return draft().lines.filter((l) => l.itemId === itemId && l.vi === vi).reduce((a, l) => a + l.qty, 0);
}

function renderSecChips() {
  const wrap = $('#secChips');
  wrap.innerHTML = '';
  state.sections.forEach((sec, i) => {
    const has = state.items.some((it) => it.sec === sec.id);
    if (!has) return;
    const b = document.createElement('button');
    b.className = 'chip-btn' + (i === 0 ? ' active' : '');
    b.textContent = sec.name;
    b.dataset.sec = sec.id;
    b.addEventListener('click', () => {
      const target = document.getElementById('sec-' + sec.id);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $$('#secChips .chip-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
    wrap.appendChild(b);
  });
}

function renderMenu(filter) {
  const q = (filter || '').trim();
  const wrap = $('#menuSections');
  wrap.innerHTML = '';
  let total = 0;

  state.sections.forEach((sec) => {
    const items = state.items.filter((it) => it.sec === sec.id && (!q || (it.name + ' ' + (it.full || '')).indexOf(q) > -1));
    if (!items.length) return;
    total += items.length;

    const block = document.createElement('section');
    block.className = 'sec-block';
    block.id = 'sec-' + sec.id;
    block.innerHTML = '<h3 class="sec-title">' + esc(sec.name) + '<span></span><em class="sec-count">' + items.length + '</em></h3>';

    const grid = document.createElement('div');
    grid.className = 'item-grid';

    items.forEach((it) => {
      const hasTwo = it.p2 != null && it.p2 !== '';
      const vars = hasTwo
        ? [{ label: it.l1 || '', price: num(it.p1) }, { label: it.l2 || '', price: num(it.p2) }]
        : [{ label: it.l1 || '', price: num(it.p1) }];

      vars.forEach((v, vi) => {
        const b = document.createElement('button');
        b.className = 'item-btn';
        b.dataset.item = it.id;
        b.dataset.vi = vi;
        b.innerHTML =
          '<span class="i-qty" hidden></span>' +
          '<span class="i-name">' + esc(q ? (it.full || it.name) : it.name) + '</span>' +
          '<span class="i-foot">' +
          (v.label ? '<span class="i-var">' + esc(v.label) + '</span>' : '<span></span>') +
          '<span class="i-price">' + money(v.price) + '<small>' + esc(currency()) + '</small></span>' +
          '</span>';
        b.addEventListener('click', () => {
          addToCart(it.id, vi);
          if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { } }
        });
        grid.appendChild(b);
      });
    });

    block.appendChild(grid);
    wrap.appendChild(block);
  });

  if (!total) wrap.innerHTML = '<div class="empty-note">مفيش صنف بالاسم ده</div>';
  syncMenuBadges();
}

function syncMenuBadges() {
  $$('.item-btn').forEach((b) => {
    const n = draftQty(b.dataset.item, Number(b.dataset.vi));
    const badge = b.querySelector('.i-qty');
    if (n > 0) {
      badge.hidden = false;
      badge.textContent = n;
      b.classList.add('in-cart');
    } else {
      badge.hidden = true;
      b.classList.remove('in-cart');
    }
  });
}

/* ===================== الطلب ===================== */
function addToCart(itemId, vi) {
  const it = itemById(itemId);
  if (!it) return;
  const d = draft();
  const price = vi === 1 ? num(it.p2) : num(it.p1);
  const variant = vi === 1 ? (it.l2 || '') : (it.l1 || '');
  const found = d.lines.find((l) => l.itemId === itemId && l.vi === vi);
  if (found) found.qty += 1;
  else d.lines.push({ itemId: it.id, vi, name: it.full || it.name, variant, price, qty: 1, note: '' });
  save();
  syncMenuBadges();
  renderCart();
}

function setQty(idx, delta) {
  const d = draft();
  const l = d.lines[idx];
  if (!l) return;
  l.qty += delta;
  if (l.qty <= 0) d.lines.splice(idx, 1);
  save();
  syncMenuBadges();
  renderCart();
}

function removeLine(idx) {
  const d = draft();
  const l = d.lines[idx];
  if (!l) return;
  d.lines.splice(idx, 1);
  save();
  syncMenuBadges();
  renderCart();
}

function renderOrderFields() {
  const d = draft();
  const wrap = $('#orderFields');
  if (d.type === 'dine') {
    wrap.innerHTML =
      '<span class="of-label">رقم الترابيزة</span>' +
      '<div class="of-row"><input class="of-input" id="fTable" type="number" inputmode="numeric" min="1" placeholder="مثال: 4" value="' + esc(d.table) + '"></div>';
  } else if (d.type === 'takeaway') {
    wrap.innerHTML =
      '<span class="of-label">اسم العميل (اختياري)</span>' +
      '<div class="of-row"><input class="of-input" id="fName" type="text" placeholder="اسم العميل" value="' + esc(d.name) + '"></div>';
  } else {
    wrap.innerHTML =
      '<span class="of-label">اسم العميل</span>' +
      '<div class="of-row"><input class="of-input" id="fName" type="text" placeholder="اسم العميل" value="' + esc(d.name) + '"></div>' +
      '<span class="of-label">رقم الموبايل</span>' +
      '<div class="of-row"><input class="of-input" id="fPhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" value="' + esc(d.phone) + '"></div>' +
      '<div class="of-row"><input class="of-input" id="fAddr" type="text" placeholder="العنوان (اختياري)" value="' + esc(d.address) + '"></div>';
  }

  const bind = (id, key) => {
    const inp = document.getElementById(id);
    if (!inp) return;
    inp.addEventListener('input', () => {
      draft()[key] = inp.value;
      inp.classList.remove('bad');
      save();
    });
  };
  bind('fTable', 'table');
  bind('fName', 'name');
  bind('fPhone', 'phone');
  bind('fAddr', 'address');
}

function renderCart() {
  const d = draft();
  $$('#orderType .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.type === d.type));
  renderOrderFields();

  const wrap = $('#cartLines');
  if (!d.lines.length) {
    wrap.innerHTML = '<div class="cart-empty">الطلب فاضي — اضغط على أي صنف من المنيو</div>';
  } else {
    wrap.innerHTML = '';
    d.lines.forEach((l, idx) => {
      const row = document.createElement('div');
      row.className = 'line';
      row.innerHTML =
        '<div class="line-main">' +
        '<div class="line-name">' + esc(l.name) + (l.variant ? ' <span class="v">' + esc(l.variant) + '</span>' : '') + '</div>' +
        (l.note ? '<span class="line-note">' + esc(l.note) + '</span>' : '') +
        '<div class="line-price">' + money(l.price) + ' × ' + l.qty + '</div>' +
        '</div>' +
        '<div class="qty">' +
        '<button data-act="minus" aria-label="تقليل">−</button>' +
        '<span>' + l.qty + '</span>' +
        '<button data-act="plus" aria-label="زيادة">+</button>' +
        '</div>' +
        '<div class="line-total">' + money(l.price * l.qty) + '</div>' +
        '<div class="line-btns">' +
        '<button class="mini-btn" data-act="note" aria-label="ملاحظة"><svg viewBox="0 0 24 24"><path d="M4 20h4L20 8l-4-4L4 16v4Z"/></svg></button>' +
        '<button class="mini-btn danger" data-act="del" aria-label="حذف"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>' +
        '</div>';
      row.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'plus') setQty(idx, 1);
        else if (act === 'minus') setQty(idx, -1);
        else if (act === 'del') removeLine(idx);
        else if (act === 'note') openNote(idx);
      });
      wrap.appendChild(row);
    });
  }

  updateTotalsUI();
  updateBar();
  $('#nextNoChip').innerHTML = 'فاتورة <bdi dir="ltr">#' + state.settings.counter + '</bdi>';
  $('#cartNo').innerHTML = '<bdi dir="ltr">#' + state.settings.counter + '</bdi>';
}

function updateTotalsUI() {
  const t = totals();
  const d = draft();
  $('#tSub').textContent = moneyC(t.sub);
  $('#tService').textContent = moneyC(t.svc);
  $('#tDelivery').textContent = moneyC(t.del);
  $('#tDiscount').textContent = moneyC(t.dis);
  $('#tNet').textContent = moneyC(t.net);
  const set = (id, v) => { const i = $(id); if (i && document.activeElement !== i) i.value = v; };
  set('#inpService', d.servicePct);
  set('#inpDelivery', d.delivery);
  set('#inpDiscount', d.discount);
}

function updateBar() {
  const d = draft();
  const n = d.lines.reduce((a, l) => a + l.qty, 0);
  $('#barCount').textContent = n ? n + ' صنف' : 'الطلب فاضي';
  $('#barTotal').textContent = moneyC(totals().net);
}

function openCart() {
  $('#cartSheet').classList.add('open');
  if (window.matchMedia('(max-width:959px)').matches) {
    $('#backdrop').classList.add('show');
    document.body.style.overflow = 'hidden';
  }
}
function closeCart() {
  $('#cartSheet').classList.remove('open');
  $('#backdrop').classList.remove('show');
  document.body.style.overflow = '';
}

/* ===================== ملاحظة الصنف ===================== */
let noteIdx = -1;
const QUICK_NOTES = ['بدون شطة', 'زيادة شطة', 'بدون بصل', 'بدون صلصة', 'زيادة تقلية', 'سفري'];

function openNote(idx) {
  const l = draft().lines[idx];
  if (!l) return;
  noteIdx = idx;
  $('#noteItemName').textContent = l.name + (l.variant ? ' — ' + l.variant : '');
  $('#noteText').value = l.note || '';
  const qn = $('#quickNotes');
  qn.innerHTML = '';
  QUICK_NOTES.forEach((q) => {
    const b = document.createElement('button');
    b.className = 'qn';
    b.type = 'button';
    b.textContent = q;
    b.addEventListener('click', () => {
      const ta = $('#noteText');
      const cur = ta.value.trim();
      ta.value = cur ? cur + '، ' + q : q;
      ta.focus();
    });
    qn.appendChild(b);
  });
  openModal('noteModal');
  setTimeout(() => $('#noteText').focus(), 120);
}

function saveNote() {
  const l = draft().lines[noteIdx];
  if (l) { l.note = $('#noteText').value.trim(); save(); renderCart(); }
  closeModal('noteModal');
}

/* ===================== المودالات ===================== */
function openModal(id) { $('#' + id).classList.add('open'); $('#' + id).setAttribute('aria-hidden', 'false'); }
function closeModal(id) { $('#' + id).classList.remove('open'); $('#' + id).setAttribute('aria-hidden', 'true'); }

let confirmCb = null;
function askConfirm(msg, cb) {
  $('#confirmMsg').textContent = msg;
  confirmCb = cb;
  openModal('confirmModal');
}

/* ===================== الفاتورة ===================== */
function makeInvoice() {
  const d = draft();
  if (!d.lines.length) { toast('الطلب فاضي — ضيف أصناف الأول'); return; }
  if (d.type === 'dine' && !String(d.table).trim()) {
    openCart();
    setTimeout(() => { const f = $('#fTable'); if (f) { f.classList.add('bad'); f.focus(); } }, 260);
    toast('اكتب رقم الترابيزة');
    return;
  }
  if (d.type === 'delivery' && (!d.name.trim() || !d.phone.trim())) {
    openCart();
    setTimeout(() => { const f = $(!d.name.trim() ? '#fName' : '#fPhone'); if (f) { f.classList.add('bad'); f.focus(); } }, 260);
    toast('اسم العميل ورقمه مطلوبين للتوصيل');
    return;
  }

  const t = totals();
  const order = {
    id: uid('o'),
    number: state.settings.counter,
    ts: Date.now(),
    type: d.type,
    table: d.type === 'dine' ? String(d.table).trim() : '',
    customer: { name: d.name.trim(), phone: d.phone.trim(), address: d.address.trim() },
    lines: d.lines.map((l) => ({ ...l })),
    subtotal: t.sub,
    servicePct: num(d.servicePct),
    service: t.svc,
    delivery: t.del,
    discount: t.dis,
    net: t.net,
    currency: currency(),
    restaurant: state.settings.name
  };

  state.settings.counter = state.settings.counter + 1;
  state.orders.unshift(order);
  const keepType = d.type;
  state.draft = newDraft(keepType);
  saveNow();

  renderCart();
  syncMenuBadges();
  renderHistory();
  renderSales();
  showInvoice(order, true);
  return order;
}

function orderMetaLine(o) {
  const bits = [TYPE_AR[o.type] || ''];
  if (o.type === 'dine' && o.table) bits.push('ترابيزة ' + o.table);
  if (o.customer && o.customer.name) bits.push('العميل: ' + o.customer.name);
  if (o.customer && o.customer.phone) bits.push(o.customer.phone);
  return bits.filter(Boolean).join(' · ');
}

function receiptHTML(o) {
  const S = state.settings;
  const cur = o.currency || S.currency;
  const rows = o.lines.map((l) =>
    '<div class="ri">' +
    '<div class="ri-main"><div class="ri-name">' + esc(l.name) + (l.variant ? ' <span class="v">' + esc(l.variant) + '</span>' : '') + '</div>' +
    (l.note ? '<div class="ri-note">• ' + esc(l.note) + '</div>' : '') + '</div>' +
    '<div class="ri-qty">' + l.qty + ' ×</div>' +
    '<div class="ri-tot">' + money(l.price * l.qty) + '</div>' +
    '</div>'
  ).join('');

  let totalsHTML = '<div class="rt-row"><span>المجموع الفرعي</span><b>' + money(o.subtotal) + '</b></div>';
  if (o.service) totalsHTML += '<div class="rt-row"><span>خدمة <bdi dir="ltr">' + money(o.servicePct) + '%</bdi></span><b>' + money(o.service) + '</b></div>';
  if (o.delivery) totalsHTML += '<div class="rt-row"><span>توصيل</span><b>' + money(o.delivery) + '</b></div>';
  if (o.discount) totalsHTML += '<div class="rt-row"><span>خصم</span><b><bdi dir="ltr">−' + money(o.discount) + '</bdi></b></div>';

  return '<div class="rcpt">' +
    '<div class="rcpt-top">' +
    '<div class="rcpt-name">' + esc(S.name) + '</div>' +
    '<div class="rcpt-tag">' + esc(S.tagline || '') + '</div>' +
    ((S.phone || S.address) ? '<div class="rcpt-contact">' + esc([S.phone, S.address].filter(Boolean).join(' · ')) + '</div>' : '') +
    '</div>' +
    '<div class="rcpt-meta">' +
    '<span>فاتورة رقم <b dir="ltr">#' + o.number + '</b></span>' +
    '<span class="m-l">' + fmtDate(o.ts) + ' — ' + fmtTime(o.ts) + '</span>' +
    '</div>' +
    '<div class="rcpt-cust">' + esc(orderMetaLine(o)) + (o.customer && o.customer.address ? ' · ' + esc(o.customer.address) : '') + '</div>' +
    '<hr class="rcpt-hr">' +
    '<div class="rcpt-items">' + rows + '</div>' +
    '<div class="rcpt-totals">' + totalsHTML +
    '<div class="rt-net"><span>الصافي</span><b>' + money(o.net) + ' ' + esc(cur) + '</b></div>' +
    '</div>' +
    '<div class="rcpt-foot"><strong>شكراً لزيارتكم</strong>' + esc(S.name) + ' · نتمنى لكم وجبة شهية</div>' +
    '</div>';
}

function showInvoice(o, fresh) {
  $('#invTitle').textContent = 'فاتورة رقم ' + o.number;
  $('#invoiceView').innerHTML = receiptHTML(o);
  const acts = $('#invoiceActions');
  acts.innerHTML = '';

  const mk = (label, cls, fn, icon) => {
    const b = document.createElement('button');
    b.className = 'btn ' + cls;
    b.innerHTML = (icon || '') + label;
    b.addEventListener('click', fn);
    acts.appendChild(b);
    return b;
  };
  const icShare = '<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 14v6h14v-6"/></svg>';
  const icPrint = '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6"/><path d="M6 18H4v-6h16v6h-2"/><path d="M6 14h12v7H6z"/></svg>';

  mk('واتساب / مشاركة', 'btn-gold', () => shareInvoice(o), icShare);
  mk('تحميل صورة', 'btn-ghost', () => downloadInvoice(o));
  mk('طباعة', 'btn-ghost', () => printInvoice(o), icPrint);

  if (fresh) {
    mk('طلب جديد', 'btn-green', () => { closeModal('invoiceModal'); closeCart(); });
  } else {
    mk('استرجاع الطلب', 'btn-green', () => restoreOrder(o));
  }

  openModal('invoiceModal');
  const body = $('#invoiceModal .modal-body');
  if (body) body.scrollTop = 0;
}

function restoreOrder(o) {
  const doIt = () => {
    const d = newDraft(o.type);
    d.table = o.table || '';
    d.name = (o.customer && o.customer.name) || '';
    d.phone = (o.customer && o.customer.phone) || '';
    d.address = (o.customer && o.customer.address) || '';
    d.servicePct = num(o.servicePct);
    d.delivery = num(o.delivery);
    d.discount = num(o.discount);
    d.lines = o.lines.map((l) => ({ ...l }));
    state.draft = d;
    saveNow();
    closeModal('invoiceModal');
    go('cashier');
    renderCart();
    syncMenuBadges();
    openCart();
    toast('تم استرجاع طلب #' + o.number);
  };
  if (draft().lines.length) {
    askConfirm('الطلب الحالي فيه أصناف. تحب نستبدله بالطلب #' + o.number + '؟', () => { closeModal('confirmModal'); doIt(); });
  } else doIt();
}

function invoiceText(o) {
  const S = state.settings;
  const cur = o.currency || S.currency;
  let s = S.name + '\nفاتورة #' + o.number + '\n' + fmtDate(o.ts) + ' — ' + fmtTime(o.ts) + '\n' + orderMetaLine(o) + '\n';
  s += '------------------------\n';
  o.lines.forEach((l) => {
    s += l.name + (l.variant ? ' (' + l.variant + ')' : '') + ' ×' + l.qty + ' = ' + money(l.price * l.qty) + '\n';
    if (l.note) s += '   • ' + l.note + '\n';
  });
  s += '------------------------\n';
  s += 'المجموع الفرعي: ' + money(o.subtotal) + '\n';
  if (o.service) s += 'خدمة ' + money(o.servicePct) + '% : ' + money(o.service) + '\n';
  if (o.delivery) s += 'توصيل: ' + money(o.delivery) + '\n';
  if (o.discount) s += 'خصم: -' + money(o.discount) + '\n';
  s += 'الصافي: ' + money(o.net) + ' ' + cur + '\n';
  s += 'شكراً لزيارتكم';
  return s;
}

/* ---------- رسم الفاتورة كصورة ---------- */
function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}

function drawInvoice(ctx, o, W) {
  const S = state.settings;
  const cur = o.currency || S.currency;
  const PAD = 46, R = W - PAD;
  const FONT = 'Cairo, "Noto Kufi Arabic", Tahoma, sans-serif';
  ctx.textBaseline = 'middle';

  const T = (str, x, y, opt) => {
    const o2 = opt || {};
    ctx.direction = o2.dir || 'rtl';
    ctx.textAlign = o2.align || 'right';
    ctx.fillStyle = o2.color || '#11201a';
    ctx.font = (o2.weight || 700) + ' ' + (o2.size || 16) + 'px ' + FONT;
    ctx.fillText(String(str), x, y);
  };
  const dashed = (x1, y, x2, color) => {
    ctx.save(); ctx.setLineDash([7, 6]); ctx.strokeStyle = color || '#ded7c4'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); ctx.restore();
  };

  // خلفية
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, 4000);

  // ترويسة
  ctx.fillStyle = '#0b3d2e'; ctx.fillRect(0, 0, W, 176);
  ctx.fillStyle = '#d9b45b'; ctx.fillRect(0, 172, W, 4);
  T(S.name, W / 2, 76, { size: 42, weight: 800, color: '#f1d79b', align: 'center' });
  if (S.tagline) T(S.tagline, W / 2, 116, { size: 17, weight: 600, color: '#c8dcd2', align: 'center' });
  const contact = [S.phone, S.address].filter(Boolean).join('   ·   ');
  if (contact) T(contact, W / 2, 146, { size: 14, weight: 600, color: '#a9c6b8', align: 'center' });

  let y = 176 + 38;

  T('فاتورة رقم #' + o.number, R, y, { size: 23, weight: 900, color: '#0b3d2e' });
  T(fmtDate(o.ts) + '  —  ' + fmtTime(o.ts), PAD, y, { size: 14, weight: 600, color: '#6c7b72', align: 'left', dir: 'ltr' });

  y += 34;
  T(orderMetaLine(o), R, y, { size: 15, weight: 700, color: '#33443b' });
  y += 22;
  if (o.customer && o.customer.address) { T('العنوان: ' + o.customer.address, R, y, { size: 13, weight: 600, color: '#6c7b72' }); y += 20; }

  y += 8;
  dashed(PAD, y, R);
  y += 28;

  T('الصنف', R, y, { size: 13, weight: 800, color: '#a3801f' });
  T('الكمية', 306, y, { size: 13, weight: 800, color: '#a3801f', align: 'center' });
  T('السعر', 178, y, { size: 13, weight: 800, color: '#a3801f', align: 'center' });
  T('الإجمالي', PAD, y, { size: 13, weight: 800, color: '#a3801f', align: 'left' });
  y += 26;

  o.lines.forEach((l) => {
    const h = l.note ? 62 : 50;
    const cy = y + (l.note ? 22 : 25);
    T(l.name + (l.variant ? ' (' + l.variant + ')' : ''), R, cy, { size: 16.5, weight: 700, color: '#11201a' });
    if (l.note) T('• ' + l.note, R, cy + 23, { size: 12.5, weight: 600, color: '#6c7b72' });
    T(l.qty, 306, cy, { size: 16, weight: 800, color: '#0b3d2e', align: 'center' });
    T(money(l.price), 178, cy, { size: 15, weight: 700, color: '#33443b', align: 'center' });
    T(money(l.price * l.qty), PAD, cy, { size: 16, weight: 900, color: '#0b3d2e', align: 'left' });
    y += h;
    ctx.save(); ctx.strokeStyle = '#eee7d6'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PAD, y - 8); ctx.lineTo(R, y - 8); ctx.stroke(); ctx.restore();
  });

  y += 22;

  const tRows = [['المجموع الفرعي', money(o.subtotal)]];
  if (o.service) tRows.push(['خدمة ' + money(o.servicePct) + '%', money(o.service)]);
  if (o.delivery) tRows.push(['توصيل', money(o.delivery)]);
  if (o.discount) tRows.push(['خصم', '−' + money(o.discount)]);

  const boxH = tRows.length * 31 + 18;
  roundRect(ctx, PAD, y, W - PAD * 2, boxH, 12, '#f8f5ec');
  let ty = y + 24;
  tRows.forEach((row) => {
    T(row[0], R - 18, ty, { size: 14.5, weight: 700, color: '#33443b' });
    T(row[1], PAD + 18, ty, { size: 14.5, weight: 900, color: '#11201a', align: 'left', dir: 'ltr' });
    ty += 31;
  });
  y += boxH + 14;

  roundRect(ctx, PAD, y, W - PAD * 2, 60, 12, '#0b3d2e');
  T('الصافي', R - 20, y + 30, { size: 17, weight: 800, color: '#f1d79b' });
  T(money(o.net) + ' ' + cur, PAD + 20, y + 30, { size: 25, weight: 900, color: '#f1d79b', align: 'left' });
  y += 60 + 24;

  ctx.fillStyle = '#0b3d2e'; ctx.fillRect(0, y, W, 96);
  T('شكراً لزيارتكم — نتمنى لكم وجبة شهية', W / 2, y + 36, { size: 16, weight: 700, color: '#f1d79b', align: 'center' });
  T(S.name + (S.phone ? ' · ' + S.phone : ''), W / 2, y + 64, { size: 13, weight: 600, color: '#a9c6b8', align: 'center' });
  y += 96;

  return y;
}

function invoiceCanvas(o) {
  const W = 820;
  const scratch = document.createElement('canvas').getContext('2d');
  const H = Math.ceil(drawInvoice(scratch, o, W));
  const dpr = 2;
  const c = document.createElement('canvas');
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  drawInvoice(ctx, o, W);
  return c;
}

function canvasBlob(c) {
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function ensureFonts() {
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { } }
}

async function downloadInvoice(o) {
  await ensureFonts();
  const c = invoiceCanvas(o);
  const blob = await canvasBlob(c);
  if (!blob) { toast('مشكلة في توليد الصورة'); return; }
  downloadBlob(blob, 'فاتورة-' + o.number + '.png');
  toast('تم تحميل صورة الفاتورة');
}

async function shareInvoice(o) {
  await ensureFonts();
  const c = invoiceCanvas(o);
  const blob = await canvasBlob(c);
  if (!blob) { toast('مشكلة في توليد الصورة'); return; }
  const file = new File([blob], 'فاتورة-' + o.number + '.png', { type: 'image/png' });
  const text = invoiceText(o);
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: text });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  downloadBlob(blob, 'فاتورة-' + o.number + '.png');
  toast('نزّلنا الصورة — الصقها في واتساب');
  setTimeout(() => { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 800);
}

function printInvoice(o) {
  const S = state.settings;
  const rows = o.lines.map((l) =>
    '<tr><td>' + esc(l.name) + (l.variant ? ' (' + esc(l.variant) + ')' : '') +
    (l.note ? '<div class="p-note">• ' + esc(l.note) + '</div>' : '') +
    '</td><td class="c">' + l.qty + '</td><td class="n">' + money(l.price) + '</td><td class="n">' + money(l.price * l.qty) + '</td></tr>'
  ).join('');

  let tot = '<div class="p-row"><span>المجموع الفرعي</span><span>' + money(o.subtotal) + '</span></div>';
  if (o.service) tot += '<div class="p-row"><span>خدمة ' + money(o.servicePct) + '%</span><span>' + money(o.service) + '</span></div>';
  if (o.delivery) tot += '<div class="p-row"><span>توصيل</span><span>' + money(o.delivery) + '</span></div>';
  if (o.discount) tot += '<div class="p-row"><span>خصم</span><span>− ' + money(o.discount) + '</span></div>';

  $('#invoicePrint').innerHTML =
    '<div class="p-top"><div class="p-name">' + esc(S.name) + '</div>' +
    (S.tagline ? '<div class="p-tag">' + esc(S.tagline) + '</div>' : '') +
    ((S.phone || S.address) ? '<div class="p-tag">' + esc([S.phone, S.address].filter(Boolean).join(' · ')) + '</div>' : '') +
    '</div>' +
    '<div class="p-row"><span>فاتورة #' + o.number + '</span><span>' + fmtDate(o.ts) + ' ' + fmtTime(o.ts) + '</span></div>' +
    '<div class="p-row"><span>' + esc(orderMetaLine(o)) + '</span><span></span></div>' +
    (o.customer && o.customer.address ? '<div class="p-row"><span>' + esc(o.customer.address) + '</span><span></span></div>' : '') +
    '<hr class="p-hr">' +
    '<table><thead><tr><th>الصنف</th><th style="text-align:center">كمية</th><th style="text-align:left">سعر</th><th style="text-align:left">إجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<hr class="p-hr">' + tot +
    '<div class="p-net"><span>الصافي</span><span>' + money(o.net) + ' ' + esc(o.currency || S.currency) + '</span></div>' +
    '<div class="p-foot">شكراً لزيارتكم<br>' + esc(S.name) + '</div>';

  setTimeout(() => window.print(), 60);
}

/* ===================== السجل ===================== */
function renderHistory() {
  const q = ($('#histSearch').value || '').trim();
  const list = $('#histList');
  const orders = state.orders.filter((o) => {
    if (!q) return true;
    const hay = ('#' + o.number + ' ' + (o.customer && o.customer.name ? o.customer.name : '') + ' ' + (o.customer && o.customer.phone ? o.customer.phone : '') + ' ' + o.table).toLowerCase();
    return hay.indexOf(q.toLowerCase()) > -1;
  });

  $('#histCount').textContent = state.orders.length + ' طلب';

  if (!orders.length) {
    list.innerHTML = '<div class="cart-empty">' + (q ? 'مفيش طلب مطابق للبحث' : 'مفيش طلبات لسه — أول فاتورة هتظهر هنا') + '</div>';
    return;
  }

  list.innerHTML = '';
  let lastDay = '';
  orders.forEach((o) => {
    const k = dayKey(o.ts);
    if (k !== lastDay) {
      lastDay = k;
      const h = document.createElement('div');
      h.className = 'day-head';
      h.textContent = dayLabel(k);
      list.appendChild(h);
    }
    const b = document.createElement('button');
    b.className = 'order-row';
    const badgeCls = o.type === 'delivery' ? ' delivery' : (o.type === 'takeaway' ? ' takeaway' : '');
    b.innerHTML =
      '<div class="or-no"><b dir="ltr">#' + o.number + '</b><span>' + fmtTime(o.ts) + '</span></div>' +
      '<div class="or-main">' +
      '<div class="or-top"><span class="badge' + badgeCls + '">' + esc(TYPE_AR[o.type] || '') + '</span>' +
      (o.table ? '<span>' + esc('ترابيزة ' + o.table) + '</span>' : '') +
      (o.customer && o.customer.name ? '<span>' + esc(o.customer.name) + '</span>' : '') + '</div>' +
      '<div class="or-sub">' + o.lines.length + ' صنف · ' + o.lines.reduce((a, l) => a + l.qty, 0) + ' قطعة · إجمالي ' + money(o.subtotal) + '</div>' +
      '</div>' +
      '<div class="or-total">' + money(o.net) + '</div>';
    b.addEventListener('click', () => showInvoice(o, false));
    list.appendChild(b);
  });
}

/* ===================== مبيعات اليوم ===================== */
function renderSales() {
  const key = $('#salesDate').value || todayKey();
  const orders = state.orders.filter((o) => dayKey(o.ts) === key);

  const count = orders.length;
  const net = r2(orders.reduce((a, o) => a + num(o.net), 0));
  const svc = r2(orders.reduce((a, o) => a + num(o.service), 0));
  const del = r2(orders.reduce((a, o) => a + num(o.delivery), 0));
  const dis = r2(orders.reduce((a, o) => a + num(o.discount), 0));
  const avg = count ? r2(net / count) : 0;

  $('#statGrid').innerHTML =
    '<div class="stat hero"><span class="s-label">إجمالي مبيعات اليوم (صافي)</span><span class="s-value">' + money(net) + ' <small>' + esc(currency()) + '</small></span></div>' +
    '<div class="stat"><span class="s-label">عدد الطلبات</span><span class="s-value">' + count + '</span></div>' +
    '<div class="stat"><span class="s-label">متوسط الفاتورة</span><span class="s-value">' + money(avg) + '</span></div>' +
    '<div class="stat"><span class="s-label">الخدمة</span><span class="s-value">' + money(svc) + '</span></div>' +
    '<div class="stat"><span class="s-label">التوصيل</span><span class="s-value">' + money(del) + '</span></div>' +
    '<div class="stat wide"><span class="s-label">الخصومات</span><span class="s-value">' + money(dis) + '</span></div>';

  // أكثر الأصناف
  const agg = {};
  orders.forEach((o) => o.lines.forEach((l) => {
    const k = l.name + (l.variant ? ' — ' + l.variant : '');
    if (!agg[k]) agg[k] = { qty: 0, rev: 0 };
    agg[k].qty += l.qty;
    agg[k].rev += l.price * l.qty;
  }));
  const top = Object.keys(agg).map((k) => ({ name: k, qty: agg[k].qty, rev: r2(agg[k].rev) })).sort((a, b) => b.qty - a.qty || b.rev - a.rev);

  if (!top.length) {
    $('#topItems').innerHTML = '<div class="cart-empty">مفيش مبيعات في اليوم ده</div>';
  } else {
    $('#topItems').innerHTML =
      '<table class="tbl"><thead><tr><th>الصنف</th><th style="width:70px;text-align:center">الكمية</th><th style="width:100px;text-align:left">الإيراد</th></tr></thead><tbody>' +
      top.slice(0, 12).map((t, i) =>
        '<tr><td class="lbl"><span class="rank' + (i < 3 ? ' top' : '') + '">' + (i + 1) + '</span>' + esc(t.name) + '</td>' +
        '<td class="num" style="text-align:center">' + t.qty + '</td>' +
        '<td class="num" style="text-align:left">' + money(t.rev) + '</td></tr>'
      ).join('') + '</tbody></table>';
  }

  // حسب النوع
  const types = ['dine', 'takeaway', 'delivery'].map((t) => {
    const os = orders.filter((o) => o.type === t);
    return { t, count: os.length, net: r2(os.reduce((a, o) => a + num(o.net), 0)) };
  });
  $('#typeSplit').innerHTML =
    '<table class="tbl"><tbody>' + types.map((x) =>
      '<tr><td class="lbl">' + TYPE_AR[x.t] + '</td><td class="muted" style="text-align:center">' + x.count + ' طلب</td>' +
      '<td class="num" style="text-align:left">' + money(x.net) + '</td></tr>'
    ).join('') + '</tbody></table>';

  // طلبات اليوم
  if (!orders.length) {
    $('#dayOrders').innerHTML = '<div class="cart-empty">مفيش طلبات في اليوم ده</div>';
  } else {
    $('#dayOrders').innerHTML = '';
    orders.slice().sort((a, b) => b.ts - a.ts).forEach((o) => {
      const b = document.createElement('button');
      b.className = 'order-row';
      b.style.marginBottom = '8px';
      b.innerHTML =
        '<div class="or-no"><b dir="ltr">#' + o.number + '</b><span>' + fmtTime(o.ts) + '</span></div>' +
        '<div class="or-main"><div class="or-top"><span class="badge">' + esc(TYPE_AR[o.type]) + '</span>' +
        (o.table ? '<span>' + esc('ترابيزة ' + o.table) + '</span>' : '') +
        (o.customer && o.customer.name ? '<span>' + esc(o.customer.name) + '</span>' : '') + '</div>' +
        '<div class="or-sub">' + o.lines.length + ' صنف · إجمالي ' + money(o.subtotal) + '</div></div>' +
        '<div class="or-total">' + money(o.net) + '</div>';
      b.addEventListener('click', () => showInvoice(o, false));
      $('#dayOrders').appendChild(b);
    });
  }
}

/* ===================== الإدارة ===================== */
function renderAdmin() {
  // select الأقسام
  const sel = $('#newItemSection');
  sel.innerHTML = state.sections.map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>').join('');

  const wrap = $('#adminSections');
  wrap.innerHTML = '';
  state.sections.forEach((sec) => {
    const items = state.items.filter((i) => i.sec === sec.id);
    const box = document.createElement('div');
    box.className = 'admin-sec';
    box.innerHTML =
      '<div class="admin-sec-head"><h4>' + esc(sec.name) + '</h4><span class="count">' + items.length + ' صنف</span></div>' +
      '<div class="items-body"></div>';
    const body = box.querySelector('.items-body');

    if (!items.length) body.innerHTML = '<div class="item-row"><span class="muted" style="font-size:12.5px;color:#6c7b72">مفيش أصناف في القسم ده</span></div>';

    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'item-row';
      const two = it.p2 != null && it.p2 !== '';
      row.innerHTML =
        '<div class="ir-name">' +
        '<input type="text" value="' + esc(it.name) + '" data-f="name" aria-label="اسم الصنف">' +
        '<div class="ir-sub">' + esc(it.full || it.name) + '</div>' +
        '</div>' +
        '<div class="pwrap">' +
        '<input type="number" inputmode="decimal" min="0" step="1" value="' + num(it.p1) + '" data-f="p1" aria-label="السعر">' +
        '<span class="plabel">' + esc(it.l1 || 'سعر') + '</span>' +
        '</div>' +
        '<div class="pwrap">' +
        (two
          ? '<input type="number" inputmode="decimal" min="0" step="1" value="' + num(it.p2) + '" data-f="p2" aria-label="السعر الثاني">' +
          '<span class="plabel">' + esc(it.l2 || 'ثاني') + '</span>'
          : '<button class="mini-btn" data-f="addp2" title="إضافة سعر ثاني" style="width:36px;height:36px"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>') +
        '</div>' +
        '<button class="mini-btn danger" data-f="del" aria-label="حذف الصنف" style="width:34px;height:34px"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>';

      row.addEventListener('change', (ev) => {
        const f = ev.target.dataset.f;
        if (f === 'name') { it.name = ev.target.value.trim() || it.name; save(); renderMenu($('#menuSearch').value); }
        else if (f === 'p1') { it.p1 = num(ev.target.value); save(); renderMenu($('#menuSearch').value); toast('تم تعديل السعر'); }
        else if (f === 'p2') { it.p2 = num(ev.target.value); save(); renderMenu($('#menuSearch').value); toast('تم تعديل السعر'); }
      });
      row.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-f]');
        if (!btn) return;
        const f = btn.dataset.f;
        if (f === 'del') {
          askConfirm('حذف الصنف «' + it.name + '» نهائيًا؟', () => {
            closeModal('confirmModal');
            state.items = state.items.filter((x) => x.id !== it.id);
            saveNow(); renderAdmin(); renderMenu($('#menuSearch').value);
            toast('تم حذف الصنف');
          });
        } else if (f === 'addp2') {
          it.l1 = it.l1 || 'عادي';
          it.p2 = num(it.p1); it.l2 = 'موتزريلا';
          saveNow(); renderAdmin(); renderMenu($('#menuSearch').value);
          toast('اتضاف سعر ثاني — عدّله من الجدول');
        }
      });
      body.appendChild(row);
    });

    // حذف قسم
    const del = document.createElement('button');
    del.className = 'mini-btn danger';
    del.style.cssText = 'width:30px;height:30px';
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
    del.title = 'حذف القسم';
    del.addEventListener('click', () => {
      if (items.length) { toast('القسم فيه أصناف — امسحها الأول'); return; }
      askConfirm('حذف قسم «' + sec.name + '»؟', () => {
        closeModal('confirmModal');
        state.sections = state.sections.filter((s) => s.id !== sec.id);
        saveNow(); renderAdmin(); renderMenu($('#menuSearch').value); renderSecChips();
      });
    });
    box.querySelector('.admin-sec-head').appendChild(del);

    wrap.appendChild(box);
  });

  // الإعدادات
  const S = state.settings;
  $('#setName').value = S.name;
  $('#setPhone').value = S.phone || '';
  $('#setAddress').value = S.address || '';
  $('#setCurrency').value = S.currency || 'ج.م';
  $('#setService').value = num(S.servicePct);
  $('#setDelivery').value = num(S.deliveryFee);
  $('#setCounter').value = S.counter;
}

function saveSettings() {
  const S = state.settings;
  S.name = $('#setName').value.trim() || 'ومين الكشري';
  S.phone = $('#setPhone').value.trim();
  S.address = $('#setAddress').value.trim();
  S.currency = $('#setCurrency').value.trim() || 'ج.م';
  S.servicePct = Math.max(0, Math.min(100, num($('#setService').value)));
  S.deliveryFee = Math.max(0, num($('#setDelivery').value));
  const c = parseInt($('#setCounter').value, 10);
  if (isFinite(c) && c > 0) S.counter = c;
  saveNow();
  $('#brandName').textContent = S.name;
  document.title = S.name + ' — نظام الكاشير';
  renderCart();
  renderMenu($('#menuSearch').value);
  toast('تم حفظ الإعدادات');
}

/* ---------- نسخة احتياطية ---------- */
function exportBackup() {
  const data = {
    app: 'wameen-pos',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    sections: state.sections,
    items: state.items,
    orders: state.orders
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, 'wameen-backup-' + dayKey(Date.now()) + '.json');
  toast('تم تصدير النسخة الاحتياطية');
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let data = null;
    try { data = JSON.parse(String(reader.result)); } catch (e) { toast('الملف مش صالح'); return; }
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.sections)) { toast('الملف مش نسخة من النظام ده'); return; }
    askConfirm('استيراد النسخة هيستبدل الأصناف والإعدادات والطلبات الحالية. متأكد؟', () => {
      closeModal('confirmModal');
      state.settings = Object.assign(seedState().settings, data.settings || {});
      state.sections = data.sections;
      state.items = data.items;
      state.orders = Array.isArray(data.orders) ? data.orders : [];
      state.draft = newDraft();
      saveNow();
      $('#brandName').textContent = state.settings.name;
      renderAll();
      toast('تم استيراد النسخة');
    });
  };
  reader.onerror = () => toast('مقدرناش نقرا الملف');
  reader.readAsText(file);
}

/* ===================== التنقل ===================== */
function go(view) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  if (view === 'sales') renderSales();
  if (view === 'history') renderHistory();
  if (view === 'admin') renderAdmin();
}

/* ===================== التهيئة ===================== */
function renderAll() {
  renderSecChips();
  renderMenu($('#menuSearch').value);
  renderCart();
  renderHistory();
  renderSales();
  renderAdmin();
}

function tickClock() {
  const now = new Date();
  $('#clock').textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
}

function init() {
  state = loadState();
  if (!state.draft) state.draft = newDraft();

  // خلفية المودال/الشيت
  const bd = document.createElement('div');
  bd.className = 'backdrop';
  bd.id = 'backdrop';
  document.body.appendChild(bd);
  bd.addEventListener('click', closeCart);

  $('#brandName').textContent = state.settings.name;
  document.title = state.settings.name + ' — نظام الكاشير';

  $('#salesDate').value = todayKey();
  tickClock();
  setInterval(tickClock, 20000);

  renderAll();

  // تنقل
  $$('.tab').forEach((t) => t.addEventListener('click', () => go(t.dataset.view)));

  // بحث المنيو
  $('#menuSearch').addEventListener('input', (e) => renderMenu(e.target.value));

  // نوع الطلب
  $$('#orderType .seg-btn').forEach((b) => b.addEventListener('click', () => {
    const d = draft();
    d.type = b.dataset.type;
    if (d.type === 'delivery' && !num(d.delivery) && num(state.settings.deliveryFee)) d.delivery = num(state.settings.deliveryFee);
    if (d.type !== 'delivery') d.delivery = 0;
    save();
    renderCart();
  }));

  // الحساب
  $('#inpService').addEventListener('input', (e) => { draft().servicePct = num(e.target.value); save(); updateTotalsUI(); updateBar(); });
  $('#inpDelivery').addEventListener('input', (e) => { draft().delivery = num(e.target.value); save(); updateTotalsUI(); updateBar(); });
  $('#inpDiscount').addEventListener('input', (e) => { draft().discount = num(e.target.value); save(); updateTotalsUI(); updateBar(); });

  // أزرار الفاتورة
  $('#btnInvoice').addEventListener('click', makeInvoice);
  $('#barInvoice').addEventListener('click', makeInvoice);
  $('#cartBarOpen').addEventListener('click', openCart);
  $('#cartClose').addEventListener('click', closeCart);
  $('#btnClear').addEventListener('click', () => {
    if (!draft().lines.length) return;
    askConfirm('تفريغ الطلب الحالي؟', () => {
      closeModal('confirmModal');
      const t = draft().type;
      state.draft = newDraft(t);
      saveNow(); renderCart(); syncMenuBadges();
      toast('تم تفريغ الطلب');
    });
  });

  // ملاحظة
  $('#btnSaveNote').addEventListener('click', saveNote);
  $('#btnClearNote').addEventListener('click', () => { $('#noteText').value = ''; saveNote(); });

  // تأكيد
  $('#confirmYes').addEventListener('click', () => { const cb = confirmCb; confirmCb = null; closeModal('confirmModal'); if (cb) cb(); });
  $('#confirmNo').addEventListener('click', () => { confirmCb = null; closeModal('confirmModal'); });

  // إغلاق المودالات
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
  $$('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) closeModal(m.id); }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $$('.modal.open').forEach((m) => closeModal(m.id)); closeCart(); }
  });

  // السجل
  $('#histSearch').addEventListener('input', renderHistory);
  // المبيعات
  $('#salesDate').addEventListener('change', renderSales);

  // الإدارة
  $$('#adminTabs .seg-btn').forEach((b) => b.addEventListener('click', () => {
    $$('#adminTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    $$('.admin-panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + b.dataset.panel));
  }));

  $('#btnAddItem').addEventListener('click', () => {
    const secId = $('#newItemSection').value;
    const name = $('#newItemName').value.trim();
    const p1 = num($('#newItemPrice').value);
    if (!secId || !name) { toast('اكتب اسم الصنف واختار القسم'); return; }
    if (!$('#newItemPrice').value.trim()) { toast('اكتب السعر'); return; }
    const sec = sectionById(secId);
    const it = { id: uid('i'), sec: secId, name: name, full: (sec ? sec.name + ' ' : '') + name, p1: p1 };
    const l1 = $('#newItemLabel1').value.trim();
    const p2raw = $('#newItemPrice2').value.trim();
    if (l1) it.l1 = l1;
    if (p2raw) {
      it.p2 = num(p2raw);
      it.l2 = $('#newItemLabel2').value.trim() || 'خيار تاني';
      if (!it.l1) it.l1 = 'عادي';
    }
    state.items.push(it);
    saveNow();
    $('#newItemName').value = ''; $('#newItemPrice').value = ''; $('#newItemPrice2').value = ''; $('#newItemLabel1').value = ''; $('#newItemLabel2').value = '';
    renderAdmin(); renderMenu($('#menuSearch').value);
    toast('تمت إضافة الصنف');
  });

  $('#btnAddSection').addEventListener('click', () => {
    const name = $('#newSectionName').value.trim();
    if (!name) { toast('اكتب اسم القسم'); return; }
    state.sections.push({ id: uid('s'), name: name });
    saveNow();
    $('#newSectionName').value = '';
    renderAdmin(); renderSecChips(); renderMenu($('#menuSearch').value);
    toast('تمت إضافة القسم');
  });

  $('#btnSaveSettings').addEventListener('click', saveSettings);
  $('#btnExport').addEventListener('click', exportBackup);
  $('#importFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importBackup(f);
    e.target.value = '';
  });
  $('#btnWipeOrders').addEventListener('click', () => {
    if (!state.orders.length) { toast('السجل فاضي أصلًا'); return; }
    askConfirm('حذف كل الطلبات (' + state.orders.length + ' طلب)؟ الخطوة دي مش بترجع.', () => {
      closeModal('confirmModal');
      state.orders = [];
      saveNow(); renderHistory(); renderSales();
      toast('تم حذف السجل');
    });
  });

  // حفظ قبل القفل
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });

  // PWA
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { });
    });
  }
}

document.addEventListener('DOMContentLoaded', init);
