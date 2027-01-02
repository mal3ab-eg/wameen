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
      whatsapp: '01202118509',
      counter: 1001
    },
    sections: MENU_DEFAULT.sections.map((s) => ({ ...s })),
    items: MENU_DEFAULT.items.map((i) => ({ ...i })),
    orders: [],
    incoming: [],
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
    people: [],
    activePerson: null,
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
    s.incoming = Array.isArray(s.incoming) ? s.incoming : [];
    /* الرقم الجاي ما ينزلش أبدًا تحت أعلى رقم اتطبع على الجهاز */
    s.settings.counter = Math.max(num(s.settings.counter) || 1001, s.orders.reduce((m, o) => Math.max(m, num(o.number)), 0) + 1);
    if (!s.draft || !Array.isArray(s.draft.lines)) s.draft = newDraft();
    return s;
  } catch (e) {
    return seedState();
  }
}

let saveTimer = null;
const consumedIncoming = {};
function writeState() {
  try {
    let incoming = (state.incoming || []).slice();
    try {
      const cur = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (cur && Array.isArray(cur.incoming)) {
        const ids = {};
        incoming.forEach((x) => { ids[x.id] = true; });
        cur.incoming.forEach((x) => { if (!ids[x.id] && !consumedIncoming[x.id]) incoming.push(x); });
      }
    } catch (e) { }
    state.incoming = incoming;
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) { console.warn('save failed', e); }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeState, 80);
}
function saveNow() {
  clearTimeout(saveTimer);
  writeState();
}

const draft = () => state.draft;
const itemById = (id) => state.items.find((i) => i.id === id);
const sectionById = (id) => state.sections.find((s) => s.id === id);
const currency = () => state.settings.currency || 'ج.م';
const moneyC = (n) => money(n) + ' ' + currency();

/* الطلب الملغي بيفضل في السجل زي ما هو، بس مش بيتحسب في مبيعات اليوم ولا في كميات الأصناف */
const isVoid = (o) => !!(o && o.status === 'voided');
const maxIssuedNumber = () => (state.orders || []).reduce((m, o) => Math.max(m, num(o.number)), 0);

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
  else d.lines.push({ itemId: it.id, vi, name: it.full || it.name, variant, price, qty: 1, note: '', personId: d.activePerson || null });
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
  renderPeopleBar();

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
        '<div class="line-tags">' +
        (l.note ? '<span class="line-note">' + esc(l.note) + '</span>' : '') +
        (d.people && d.people.length
          ? '<button class="person-chip' + (l.personId ? '' : ' none') + '" data-act="person">' + esc(personName(l.personId)) + '</button>'
          : '') +
        '</div>' +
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
        else if (act === 'person') openPersonPicker(idx);
      });
      wrap.appendChild(row);
    });
  }

  updateTotalsUI();
  updateBar();
  $('#nextNoChip').innerHTML = '<span class="lbl">فاتورة </span><bdi dir="ltr">#' + state.settings.counter + '</bdi>';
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
let invBusy = false;

/* الرقم الجاي: عداد واحد في السحابة (معاملة ذرّية)، ولو مفيش نت بنكمل من أعلى رقم على الجهاز */
async function nextInvoiceNumber() {
  const localNext = Math.max(num(state.settings.counter) || 1001, maxIssuedNumber() + 1);
  if (window.Cloud && Cloud.ready && Cloud.online && Cloud.online()) {
    try {
      const n = await Cloud.nextNumber(localNext - 1);
      if (n && n >= localNext) { state.settings.counter = n + 1; return n; }
    } catch (e) { }
  }
  state.settings.counter = localNext;
  return localNext;
}

async function makeInvoice(afterMode) {
  if (invBusy) return;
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

  invBusy = true;
  try {
    const t = totals();
    const number = await nextInvoiceNumber();
    if (state.draft !== d) { toast('الطلب اتغير — اضغط فاتورة تاني'); return; }
    const order = {
      id: uid('o'),
      number: number,
      ts: Date.now(),
      type: d.type,
      table: d.type === 'dine' ? String(d.table).trim() : '',
      customer: { name: d.name.trim(), phone: d.phone.trim(), address: d.address.trim() },
      people: (d.people || []).map((p) => ({ ...p })),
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
    if (d.cloudId) order.cloudId = d.cloudId;

    if (d.cloudId && window.Cloud) {
      Cloud.setStatus(d.cloudId, 'done');
      consumedIncoming[d.cloudId] = true;
      state.incoming = (state.incoming || []).filter((x) => x.id !== d.cloudId);
    }
    state.settings.counter = number + 1;
    state.orders.unshift(order);
    const keepType = d.type;
    state.draft = newDraft(keepType);
    saveNow();

    renderCart();
    syncMenuBadges();
    renderHistory();
    renderSales();
    renderIncoming();
    showInvoice(order, true, afterMode);
    return order;
  } finally {
    invBusy = false;
  }
}

function orderMetaLine(o) {
  const bits = [TYPE_AR[o.type] || ''];
  if (o.type === 'dine' && o.table) bits.push('ترابيزة ' + o.table);
  if (o.customer && o.customer.name) bits.push('العميل: ' + o.customer.name);
  if (o.customer && o.customer.phone) bits.push(o.customer.phone);
  return bits.filter(Boolean).join(' · ');
}

function receiptHTML(o, opts) {
  const S = state.settings;
  const cur = o.currency || S.currency;
  const person = (opts && opts.person) || null;
  const lines = person ? person.lines : o.lines;

  const rows = lines.map((l) =>
    '<div class="ri">' +
    '<div class="ri-main"><div class="ri-name">' + esc(l.name) + (l.variant ? ' <span class="v">' + esc(l.variant) + '</span>' : '') + '</div>' +
    (l.note ? '<div class="ri-note">• ' + esc(l.note) + '</div>' : '') + '</div>' +
    '<div class="ri-qty">' + l.qty + ' ×</div>' +
    '<div class="ri-tot">' + money(l.price * l.qty) + '</div>' +
    '</div>'
  ).join('');

  let totalsHTML = '';
  if (person) {
    totalsHTML += '<div class="rt-row"><span>المجموع الفرعي</span><b>' + money(person.sub) + '</b></div>';
    if (person.service) totalsHTML += '<div class="rt-row"><span>خدمة (حصته من <bdi dir="ltr">' + money(o.servicePct) + '%</bdi>)</span><b>' + money(person.service) + '</b></div>';
    if (person.delivery) totalsHTML += '<div class="rt-row"><span>توصيل (حصته)</span><b>' + money(person.delivery) + '</b></div>';
    if (person.discount) totalsHTML += '<div class="rt-row"><span>خصم (حصته)</span><b><bdi dir="ltr">−' + money(person.discount) + '</bdi></b></div>';
  } else {
    totalsHTML += '<div class="rt-row"><span>المجموع الفرعي</span><b>' + money(o.subtotal) + '</b></div>';
    if (o.service) totalsHTML += '<div class="rt-row"><span>خدمة <bdi dir="ltr">' + money(o.servicePct) + '%</bdi></span><b>' + money(o.service) + '</b></div>';
    if (o.delivery) totalsHTML += '<div class="rt-row"><span>توصيل</span><b>' + money(o.delivery) + '</b></div>';
    if (o.discount) totalsHTML += '<div class="rt-row"><span>خصم</span><b><bdi dir="ltr">−' + money(o.discount) + '</bdi></b></div>';
  }
  const netVal = person ? person.total : o.net;

  return '<div class="rcpt">' +
    '<div class="rcpt-top">' +
    '<div class="rcpt-name">' + esc(S.name) + '</div>' +
    '<div class="rcpt-tag">' + esc(S.tagline || '') + '</div>' +
    ((S.phone || S.address) ? '<div class="rcpt-contact">' + esc([S.phone, S.address].filter(Boolean).join(' · ')) + '</div>' : '') +
    (person ? '<div class="rcpt-sub">حساب: ' + esc(person.name) + '</div>' : '') +
    '</div>' +
    '<div class="rcpt-meta">' +
    '<span>فاتورة رقم <b dir="ltr">#' + o.number + '</b></span>' +
    '<span class="m-l">' + fmtDate(o.ts) + ' — ' + fmtTime(o.ts) + '</span>' +
    '</div>' +
    (isVoid(o) ? '<div class="rcpt-void">فاتورة ملغية</div>' : '') +
    '<div class="rcpt-cust">' + esc(orderMetaLine(o)) + (o.customer && o.customer.address ? ' · ' + esc(o.customer.address) : '') + '</div>' +
    '<hr class="rcpt-hr">' +
    '<div class="rcpt-items">' + rows + '</div>' +
    '<div class="rcpt-totals">' + totalsHTML +
    '<div class="rt-net"><span>' + (person ? 'إجمالي ' + esc(person.name) : 'الصافي') + '</span><b>' + money(netVal) + ' ' + esc(cur) + '</b></div>' +
    '</div>' +
    '<div class="rcpt-foot"><strong>شكراً لزيارتكم</strong>' +
    (person ? 'جزء من فاتورة #' + o.number + ' · إجمالي الفاتورة ' + money(o.net) + ' ' + esc(cur) : esc(S.name) + ' · نتمنى لكم وجبة شهية') +
    '</div>' +
    '</div>';
}

let invMode = 'total';
let invOrder = null;
let invFresh = false;

function showInvoice(o, fresh, mode) {
  invOrder = o;
  invFresh = !!fresh;
  invMode = mode === 'persons' ? 'persons' : 'total';
  renderInvoiceModal();
  openModal('invoiceModal');
  const body = $('#invoiceModal .modal-body');
  if (body) body.scrollTop = 0;
}

function renderInvoiceModal() {
  const o = invOrder;
  if (!o) return;
  const groups = splitGroups(o);
  const hasPeople = groups.length > 1 || (o.people && o.people.length > 0);
  const v = isVoid(o);
  $('#invTitle').textContent = (v ? 'فاتورة ملغية رقم ' : 'فاتورة رقم ') + o.number;

  let body = '';
  if (v) {
    body += '<div class="inv-void">الطلب ده ملغي — مش محسوب في مبيعات اليوم ولا في كميات الأصناف. تقدر ترجع في الإلغاء أو تحذفه نهائيًا من تحت.</div>';
  }
  if (hasPeople) {
    body += '<div class="inv-mode">' +
      '<button data-invmode="total" class="' + (invMode === 'total' ? 'active' : '') + '">فاتورة إجمالية</button>' +
      '<button data-invmode="persons" class="' + (invMode === 'persons' ? 'active' : '') + '">فاتورة لكل شخص</button>' +
      '</div>';
  }
  if (invMode === 'persons' && groups.length) {
    groups.forEach((g) => {
      body += '<div class="person-receipt-wrap"><div class="pr-label">• ' + esc(g.name) + '</div>' + receiptHTML(o, { person: g }) + '</div>';
    });
  } else {
    body += receiptHTML(o);
  }
  $('#invoiceView').innerHTML = body;
  $$('#invoiceView [data-invmode]').forEach((b) => b.addEventListener('click', () => {
    invMode = b.dataset.invmode;
    renderInvoiceModal();
  }));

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

  if (v) {
    mk('تراجع عن الإلغاء', 'btn-green', () => unvoidOrder(o));
    mk('حذف الطلب نهائيًا', 'btn-danger', () => deleteOrder(o));
    mk('طباعة', 'btn-ghost', () => printInvoice(o), icPrint);
  } else {
    if (invMode === 'persons' && groups.length) {
      mk('واتساب / مشاركة', 'btn-gold', () => sharePerPerson(o), icShare);
      mk('تحميل صورة', 'btn-ghost', () => downloadPerPerson(o));
      mk('طباعة', 'btn-ghost', () => printInvoice(o, { persons: true }), icPrint);
    } else {
      mk('واتساب / مشاركة', 'btn-gold', () => shareInvoice(o), icShare);
      mk('تحميل صورة', 'btn-ghost', () => downloadInvoice(o));
      mk('طباعة', 'btn-ghost', () => printInvoice(o), icPrint);
    }
    if (groups.length > 1) mk('تقسيم الحساب', 'btn-ghost', () => { closeModal('invoiceModal'); openSplitView(o); });
    if (invFresh) mk('طلب جديد', 'btn-green', () => { closeModal('invoiceModal'); closeCart(); });
    else mk('استرجاع الطلب', 'btn-green', () => restoreOrder(o));
    mk('إلغاء الطلب', 'btn-danger', () => askVoid(o));
  }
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
    d.people = (o.people || []).map((p) => ({ ...p }));
    d.activePerson = null;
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

function printBlockHTML(o, person) {
  const S = state.settings;
  const lines = person ? person.lines : o.lines;
  const rows = lines.map((l) =>
    '<tr><td>' + esc(l.name) + (l.variant ? ' (' + esc(l.variant) + ')' : '') +
    (l.note ? '<div class="p-note">• ' + esc(l.note) + '</div>' : '') +
    '</td><td class="c">' + l.qty + '</td><td class="n">' + money(l.price) + '</td><td class="n">' + money(l.price * l.qty) + '</td></tr>'
  ).join('');

  let tot = '<div class="p-row"><span>المجموع الفرعي</span><span>' + money(person ? person.sub : o.subtotal) + '</span></div>';
  if (person) {
    if (person.service) tot += '<div class="p-row"><span>خدمة (حصته)</span><span>' + money(person.service) + '</span></div>';
    if (person.delivery) tot += '<div class="p-row"><span>توصيل (حصته)</span><span>' + money(person.delivery) + '</span></div>';
    if (person.discount) tot += '<div class="p-row"><span>خصم (حصته)</span><span>-' + money(person.discount) + '</span></div>';
  } else {
    if (o.service) tot += '<div class="p-row"><span>خدمة ' + money(o.servicePct) + '%</span><span>' + money(o.service) + '</span></div>';
    if (o.delivery) tot += '<div class="p-row"><span>توصيل</span><span>' + money(o.delivery) + '</span></div>';
    if (o.discount) tot += '<div class="p-row"><span>خصم</span><span>-' + money(o.discount) + '</span></div>';
  }
  const net = person ? person.total : o.net;

  return '<div class="p-block">' +
    '<div class="p-top"><div class="p-name">' + esc(S.name) + '</div>' +
    (S.tagline ? '<div class="p-tag">' + esc(S.tagline) + '</div>' : '') +
    ((S.phone || S.address) ? '<div class="p-tag">' + esc([S.phone, S.address].filter(Boolean).join(' · ')) + '</div>' : '') +
    (person ? '<div class="p-tag">حساب: ' + esc(person.name) + '</div>' : '') +
    '</div>' +
    '<div class="p-row"><span>فاتورة #' + o.number + '</span><span>' + fmtDate(o.ts) + ' ' + fmtTime(o.ts) + '</span></div>' +
    '<div class="p-row"><span>' + esc(orderMetaLine(o)) + '</span><span></span></div>' +
    (o.customer && o.customer.address ? '<div class="p-row"><span>' + esc(o.customer.address) + '</span><span></span></div>' : '') +
    '<hr class="p-hr">' +
    '<table><thead><tr><th>الصنف</th><th style="text-align:center">كمية</th><th style="text-align:left">سعر</th><th style="text-align:left">إجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<hr class="p-hr">' + tot +
    '<div class="p-net"><span>' + (person ? 'إجمالي ' + esc(person.name) : 'الصافي') + '</span><span>' + money(net) + ' ' + esc(o.currency || S.currency) + '</span></div>' +
    '<div class="p-foot">' + (person ? 'جزء من فاتورة #' + o.number + ' — إجمالي الفاتورة ' + money(o.net) : 'شكراً لزيارتكم<br>' + esc(S.name)) + '</div>' +
    '</div>';
}

function printInvoice(o, opts) {
  const groups = (opts && opts.persons) ? splitGroups(o) : null;
  const blocks = groups && groups.length ? groups.map((g) => printBlockHTML(o, g)) : [printBlockHTML(o, null)];
  $('#invoicePrint').innerHTML = blocks.join('<div class="p-break"></div>');
  setTimeout(() => window.print(), 60);
}

/* ===================== إلغاء وحذف طلب ===================== */
function patchCloudOrder(id, status) {
  if (!id) return;
  cloudOrders.forEach((c) => { if (c.id === id) c.status = status; });
}

function voidOrder(o) {
  if (!o || isVoid(o)) return;
  o.status = 'voided';
  o.voidedAt = Date.now();
  if (o.cloudId && window.Cloud) Cloud.setStatus(o.cloudId, 'cancelled');
  patchCloudOrder(o.cloudId, 'cancelled');
  saveNow();
  renderHistory(); renderSales(); renderIncoming();
  if (invOrder === o && $('#invoiceModal').classList.contains('open')) renderInvoiceModal();
  toast('تم إلغاء طلب #' + o.number + ' — اتشال من مبيعات اليوم');
}

function unvoidOrder(o) {
  if (!o || !isVoid(o)) return;
  delete o.status;
  delete o.voidedAt;
  if (o.cloudId && window.Cloud) Cloud.setStatus(o.cloudId, 'done');
  patchCloudOrder(o.cloudId, 'done');
  saveNow();
  renderHistory(); renderSales(); renderIncoming();
  if (invOrder === o && $('#invoiceModal').classList.contains('open')) renderInvoiceModal();
  toast('تم التراجع — طلب #' + o.number + ' رجع للحساب');
}

function deleteOrder(o) {
  if (!o || !isVoid(o)) return;
  askConfirm('حذف طلب #' + o.number + ' نهائيًا؟ إجمالي الفاتورة ' + moneyC(o.net) + '. الخطوة دي مش بترجع.', () => {
    closeModal('confirmModal');
    const i = state.orders.indexOf(o);
    if (i > -1) state.orders.splice(i, 1);
    if (o.cloudId && window.Cloud) Cloud.remove(o.cloudId);
    const gone = o.cloudId || o.id;
    state.incoming = (state.incoming || []).filter((x) => x.id !== gone);
    consumedIncoming[gone] = true;
    cloudOrders = cloudOrders.filter((c) => c.id !== o.cloudId);
    if (invOrder === o) { invOrder = null; closeModal('invoiceModal'); }
    saveNow();
    renderHistory(); renderSales(); renderIncoming();
    toast('تم حذف طلب #' + o.number + ' من السجل');
  });
}

function askVoid(o) {
  askConfirm('إلغاء طلب #' + o.number + ' (' + moneyC(o.net) + ')؟ هيطلع من مبيعات اليوم، وبيفضل في السجل وعليه علامة «ملغي».', () => {
    closeModal('confirmModal');
    voidOrder(o);
  });
}

/* ===================== السجل ===================== */
function orderRowEl(o, opts) {
  const v = isVoid(o);
  const row = document.createElement('div');
  row.className = 'order-row' + (v ? ' voided' : '');
  if (opts && opts.margin) row.style.marginBottom = '8px';
  const badgeCls = o.type === 'delivery' ? ' delivery' : (o.type === 'takeaway' ? ' takeaway' : '');
  row.innerHTML =
    '<button class="or-open" type="button">' +
    '<div class="or-no"><b dir="ltr">#' + o.number + '</b><span>' + fmtTime(o.ts) + '</span></div>' +
    '<div class="or-main">' +
    '<div class="or-top"><span class="badge' + badgeCls + '">' + esc(TYPE_AR[o.type] || '') + '</span>' +
    (v ? '<span class="badge void">ملغي</span>' : '') +
    ((o.people && o.people.length) ? '<span class="badge">مقسّم ' + o.people.length + '</span>' : '') +
    (o.table ? '<span>' + esc('ترابيزة ' + o.table) + '</span>' : '') +
    (o.customer && o.customer.name ? '<span>' + esc(o.customer.name) + '</span>' : '') + '</div>' +
    '<div class="or-sub">' + o.lines.length + ' صنف · ' + o.lines.reduce((a, l) => a + l.qty, 0) + ' قطعة · إجمالي ' + money(o.subtotal) + '</div>' +
    '</div>' +
    '<div class="or-total">' + money(o.net) + '</div>' +
    '</button>' +
    '<div class="or-acts">' +
    (v
      ? '<button class="or-btn ghost" type="button" data-act="undo">تراجع</button>' +
        '<button class="or-btn danger" type="button" data-act="del">حذف</button>'
      : '<button class="or-btn danger" type="button" data-act="void">إلغاء الطلب</button>') +
    '</div>';
  row.querySelector('.or-open').addEventListener('click', () => showInvoice(o, false));
  const bUndo = row.querySelector('[data-act="undo"]');
  if (bUndo) bUndo.addEventListener('click', () => unvoidOrder(o));
  const bDel = row.querySelector('[data-act="del"]');
  if (bDel) bDel.addEventListener('click', () => deleteOrder(o));
  const bVoid = row.querySelector('[data-act="void"]');
  if (bVoid) bVoid.addEventListener('click', () => askVoid(o));
  return row;
}

function renderHistory() {
  const q = ($('#histSearch').value || '').trim();
  const list = $('#histList');
  const orders = state.orders.filter((o) => {
    if (!q) return true;
    const hay = ('#' + o.number + ' ' + (o.customer && o.customer.name ? o.customer.name : '') + ' ' + (o.customer && o.customer.phone ? o.customer.phone : '') + ' ' + o.table).toLowerCase();
    return hay.indexOf(q.toLowerCase()) > -1;
  });

  const voids = state.orders.filter(isVoid).length;
  $('#histCount').textContent = state.orders.length + ' طلب' + (voids ? ' · ' + voids + ' ملغي' : '');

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
    list.appendChild(orderRowEl(o));
  });
}

/* ===================== مبيعات اليوم ===================== */
function renderSales() {
  const key = $('#salesDate').value || todayKey();
  const dayAll = state.orders.filter((o) => dayKey(o.ts) === key);
  const orders = dayAll.filter((o) => !isVoid(o));
  const voids = dayAll.filter(isVoid);

  const count = orders.length;
  const net = r2(orders.reduce((a, o) => a + num(o.net), 0));
  const svc = r2(orders.reduce((a, o) => a + num(o.service), 0));
  const del = r2(orders.reduce((a, o) => a + num(o.delivery), 0));
  const dis = r2(orders.reduce((a, o) => a + num(o.discount), 0));
  const avg = count ? r2(net / count) : 0;
  const voidNet = r2(voids.reduce((a, o) => a + num(o.net), 0));

  $('#statGrid').innerHTML =
    '<div class="stat hero"><span class="s-label">إجمالي مبيعات اليوم (صافي)</span><span class="s-value">' + money(net) + ' <small>' + esc(currency()) + '</small></span></div>' +
    '<div class="stat"><span class="s-label">عدد الطلبات</span><span class="s-value">' + count + '</span></div>' +
    '<div class="stat"><span class="s-label">متوسط الفاتورة</span><span class="s-value">' + money(avg) + '</span></div>' +
    '<div class="stat"><span class="s-label">الخدمة</span><span class="s-value">' + money(svc) + '</span></div>' +
    '<div class="stat"><span class="s-label">التوصيل</span><span class="s-value">' + money(del) + '</span></div>' +
    '<div class="stat wide"><span class="s-label">الخصومات</span><span class="s-value">' + money(dis) + '</span></div>' +
    (voids.length ? '<div class="stat wide void-stat"><span class="s-label">ملغي (مش محسوب في الإجمالي)</span><span class="s-value">' + voids.length + ' طلب · ' + money(voidNet) + ' <small>' + esc(currency()) + '</small></span></div>' : '');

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
  if (!dayAll.length) {
    $('#dayOrders').innerHTML = '<div class="cart-empty">مفيش طلبات في اليوم ده</div>';
  } else {
    $('#dayOrders').innerHTML = '';
    dayAll.slice().sort((a, b) => b.ts - a.ts).forEach((o) => {
      $('#dayOrders').appendChild(orderRowEl(o, { margin: true }));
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
  $('#setWhatsapp').value = S.whatsapp || '01202118509';
  const pv = $('#btnPreviewCust');
  if (pv) pv.href = appBaseUrl() + '?order=1';
  if ($('#qrGrid') && !$('#qrGrid').children.length) makeQRs();
}

function saveSettings() {
  const S = state.settings;
  S.name = $('#setName').value.trim() || 'ومين الكشري';
  S.phone = $('#setPhone').value.trim();
  S.address = $('#setAddress').value.trim();
  S.currency = $('#setCurrency').value.trim() || 'ج.م';
  S.servicePct = Math.max(0, Math.min(100, num($('#setService').value)));
  S.deliveryFee = Math.max(0, num($('#setDelivery').value));
  S.whatsapp = $('#setWhatsapp').value.trim() || '01202118509';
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
  renderIncoming();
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
  if (isCustomerMode()) { initCustomer(); return; }
  /* بوابة القفل: أول تشغيل بيطلب رقم سري، وبعدها كل فتح للكاشير بيطلب الرقم */
  cashierGate(function () {
    bootCashier();
    lockWire();
  });
}

function bootCashier() {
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

  $('#btnOpenSplit').addEventListener('click', () => openSplitView('draft'));
  $('#btnMakeQR').addEventListener('click', makeQRs);
  $('#btnPrintQR').addEventListener('click', printQRs);
  $('#btnSaveRename').addEventListener('click', saveRename);
  $('#btnDeletePerson').addEventListener('click', () => deletePerson(renameTarget));
  $('#renameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveRename(); });

  $('#btnSaveSettings').addEventListener('click', saveSettings);
  $('#btnExport').addEventListener('click', exportBackup);
  $('#importFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importBackup(f);
    e.target.value = '';
  });

  // حفظ قبل القفل
  startCloudCashier();
  refreshIncoming();
  window.addEventListener('focus', refreshIncoming);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshIncoming(); });
  setInterval(() => { if (document.visibilityState === 'visible') refreshIncoming(); }, 5000);

  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });

  // PWA
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { });
    });
  }
}


/* ===================== تقسيم الحساب ===================== */
function personName(id) {
  const d = draft();
  if (!id) return 'الكل';
  const p = (d.people || []).find((x) => x.id === id);
  return p ? p.name : 'الكل';
}

function renderPeopleBar() {
  const d = draft();
  if (!d.people) d.people = [];
  const wrap = $('#peopleChips');
  if (!wrap) return;
  wrap.innerHTML = '';

  const all = document.createElement('button');
  all.className = 'pchip' + (d.activePerson ? '' : ' active');
  all.textContent = 'الكل';
  all.addEventListener('click', () => { d.activePerson = null; save(); renderPeopleBar(); });
  wrap.appendChild(all);

  d.people.forEach((p) => {
    const n = d.lines.filter((l) => l.personId === p.id).length;
    const b = document.createElement('button');
    b.className = 'pchip' + (d.activePerson === p.id ? ' active' : '');
    b.innerHTML = '<span>' + esc(p.name) + '</span>';
    b.addEventListener('click', () => {
      d.activePerson = p.id;
      save();
      renderPeopleBar();
      toast('الأصناف الجديدة هتتحسب على ' + p.name);
    });
    wrap.appendChild(b);
  });

  const add = document.createElement('button');
  add.className = 'pchip add';
  add.textContent = '+ شخص';
  add.addEventListener('click', addPerson);
  wrap.appendChild(add);

  const un = d.lines.filter((l) => !l.personId).length;
  const hint = $('#pbHint');
  if (hint) hint.textContent = d.people.length ? (un ? un + ' صنف على «الكل»' : 'كله متوزّع') : '';
  const view = $('#btnOpenSplit');
  if (view) view.style.display = d.people.length ? '' : 'none';
}

function addPerson() {
  const d = draft();
  if (!d.people) d.people = [];
  const used = {};
  d.people.forEach((p) => { used[p.name] = true; });
  let n = d.people.length + 1;
  while (used['شخص ' + n]) n++;
  const p = { id: uid('p'), name: 'شخص ' + n };
  d.people.push(p);
  d.activePerson = p.id;
  save();
  renderCart();
  toast('اتضاف شخص «' + p.name + '» — الأصناف الجديدة عليه');
}

function openPersonPicker(idx) {
  const d = draft();
  const line = d.lines[idx];
  if (!line) return;
  const wrap = $('#personPicker');
  wrap.innerHTML = '';
  const opts = [{ id: null, name: 'الكل (بدون تخصيص)' }].concat(d.people || []);
  opts.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'pp-btn' + ((line.personId || null) === p.id ? ' on' : '');
    b.innerHTML = '<span class="pp-dot">' + (p.id ? (i) : '•') + '</span><span>' + esc(p.name) + '</span>';
    b.addEventListener('click', () => {
      line.personId = p.id;
      save();
      closeModal('personModal');
      renderCart();
      if ($('#splitModal').classList.contains('open')) openSplitView('draft');
    });
    wrap.appendChild(b);
  });
  openModal('personModal');
}

function draftAsOrder() {
  const d = draft();
  const t = totals();
  return {
    number: state.settings.counter,
    ts: Date.now(),
    type: d.type,
    table: d.table,
    customer: { name: d.name, phone: d.phone, address: d.address },
    people: (d.people || []).map((p) => ({ ...p })),
    lines: d.lines,
    subtotal: t.sub,
    servicePct: num(d.servicePct),
    service: t.svc,
    delivery: t.del,
    discount: t.dis,
    net: t.net,
    currency: currency()
  };
}

function splitGroups(o) {
  const people = (o && o.people) || [];
  const lines = (o && o.lines) || [];
  if (!lines.length) return [];
  const map = new Map();
  people.forEach((p) => map.set(p.id, { id: p.id, name: p.name, lines: [], sub: 0 }));
  const un = { id: null, name: 'الكل (بدون تخصيص)', lines: [], sub: 0 };
  lines.forEach((l) => {
    const g = (l.personId && map.get(l.personId)) || un;
    g.lines.push(l);
    g.sub += num(l.price) * num(l.qty);
  });
  const groups = [];
  people.forEach((p) => { const g = map.get(p.id); if (g.lines.length) groups.push(g); });
  if (un.lines.length) groups.push(un);

  const totalSub = groups.reduce((a, g) => a + g.sub, 0) || 1;
  const svc = num(o.service), del = num(o.delivery), dis = num(o.discount);
  let aS = 0, aD = 0, aX = 0;
  groups.forEach((g, i) => {
    g.sub = r2(g.sub);
    const w = g.sub / totalSub;
    const last = i === groups.length - 1;
    g.service = last ? r2(svc - aS) : r2(svc * w);
    g.delivery = last ? r2(del - aD) : r2(del * w);
    g.discount = last ? r2(dis - aX) : r2(dis * w);
    aS += g.service; aD += g.delivery; aX += g.discount;
    g.total = r2(g.sub + g.service + g.delivery - g.discount);
  });
  return groups;
}

function splitNoteHTML(o) {
  const cur = o.currency || currency();
  const bits = ['الخدمة (' + money(num(o.servicePct)) + '%)'];
  if (num(o.delivery)) bits.push('التوصيل');
  if (num(o.discount)) bits.push('الخصم');
  return '<div class="split-note">' + bits.join(' و') +
    ' بيتوزّعوا على الأفراد بنسبة قيمة طلب كل واحد فيهم — اللي طلب أكتر بيدفع حصته أكتر.<br>مجموع حصص الأفراد = <b>' +
    money(o.net) + ' ' + esc(cur) + '</b> = صافي الفاتورة.</div>';
}

function splitCardHTML(g, o, editable) {
  const rows = g.lines.map((l) =>
    '<div class="sp-line"><span class="sl-n">' + esc(l.name) + (l.variant ? ' <span class="v">' + esc(l.variant) + '</span>' : '') + '</span>' +
    '<span class="sl-q">' + l.qty + '×</span><span class="sl-p">' + money(l.price * l.qty) + '</span></div>'
  ).join('');
  let tot = '<div class="sp-row"><span>المجموع الفرعي</span><b>' + money(g.sub) + '</b></div>';
  if (g.service) tot += '<div class="sp-row"><span>الخدمة (حصته)</span><b>' + money(g.service) + '</b></div>';
  if (g.delivery) tot += '<div class="sp-row"><span>التوصيل (حصته)</span><b>' + money(g.delivery) + '</b></div>';
  if (g.discount) tot += '<div class="sp-row"><span>الخصم (حصته)</span><b><bdi dir="ltr">−' + money(g.discount) + '</bdi></b></div>';
  return '<div class="split-card">' +
    '<div class="sp-head"><span class="sp-name">' + esc(g.name) + '</span>' +
    (editable && g.id ? '<button class="sp-edit" data-rename="' + esc(g.id) + '" aria-label="تعديل الاسم"><svg viewBox="0 0 24 24"><path d="M4 20h4L20 8l-4-4L4 16v4Z"/></svg></button>' : '') +
    '<span class="sp-total">' + money(g.total) + '</span></div>' +
    '<div class="sp-lines">' + rows + '</div>' +
    '<div class="sp-totals">' + tot + '</div>' +
    '<div class="sp-net"><span>إجمالي ' + esc(g.name) + '</span><b>' + money(g.total) + ' ' + esc(o.currency || currency()) + '</b></div>' +
    '</div>';
}

let splitTarget = null;

function openSplitView(target) {
  const o = (target === 'draft') ? draftAsOrder() : target;
  splitTarget = target;
  const groups = splitGroups(o);
  if (!groups.length) { toast('ضيف أصناف الأول'); return; }
  const editable = (target === 'draft');
  $('#splitBody').innerHTML = splitNoteHTML(o) + groups.map((g) => splitCardHTML(g, o, editable)).join('');
  if (editable) {
    $$('#splitBody [data-rename]').forEach((b) => b.addEventListener('click', () => renamePerson(b.dataset.rename)));
  }
  const acts = $('#splitActions');
  acts.innerHTML = '';
  const mk = (label, cls, fn) => {
    const b = document.createElement('button');
    b.className = 'btn ' + cls;
    b.textContent = label;
    b.addEventListener('click', fn);
    acts.appendChild(b);
  };
  if (editable) {
    mk('إصدار الفواتير', 'btn-gold', () => { closeModal('splitModal'); makeInvoice('persons'); });
  } else {
    mk('فواتير الأفراد', 'btn-gold', () => { closeModal('splitModal'); showInvoice(o, false, 'persons'); });
    mk('طباعة للكل', 'btn-ghost', () => printInvoice(o, { persons: true }));
  }
  mk('إغلاق', 'btn-ghost', () => closeModal('splitModal'));
  openModal('splitModal');
}

let renameTarget = null;

function renamePerson(id) {
  const p = (draft().people || []).find((x) => x.id === id);
  if (!p) return;
  renameTarget = id;
  $('#renameInput').value = p.name;
  openModal('renameModal');
  setTimeout(() => $('#renameInput').focus(), 130);
}

function saveRename() {
  const p = (draft().people || []).find((x) => x.id === renameTarget);
  const v = $('#renameInput').value.trim();
  if (p && v) { p.name = v; save(); }
  closeModal('renameModal');
  renderCart();
  if ($('#splitModal').classList.contains('open')) openSplitView('draft');
}

function deletePerson(id) {
  const d = draft();
  const p = (d.people || []).find((x) => x.id === id);
  if (!p) return;
  const n = d.lines.filter((l) => l.personId === id).length;
  const doIt = () => {
    d.people = d.people.filter((x) => x.id !== id);
    d.lines.forEach((l) => { if (l.personId === id) l.personId = null; });
    if (d.activePerson === id) d.activePerson = null;
    save();
    closeModal('renameModal');
    renderCart();
    if ($('#splitModal').classList.contains('open')) openSplitView('draft');
    toast('اتحذف ' + p.name);
  };
  if (n) askConfirm('حذف «' + p.name + '»؟ الـ' + n + ' صنف بتوعه هيرجعوا على «الكل».', () => { closeModal('confirmModal'); doIt(); });
  else doIt();
}

/* ---------- فواتير الأفراد كصورة ---------- */
function drawPersonBlock(ctx, o, g, W, y0) {
  const S = state.settings;
  const cur = o.currency || S.currency;
  const PAD = 36, R = W - PAD;
  const FONT = 'Cairo, "Noto Kufi Arabic", Tahoma, sans-serif';
  const T = (str, x, y, opt) => {
    const o2 = opt || {};
    ctx.direction = o2.dir || 'rtl';
    ctx.textAlign = o2.align || 'right';
    ctx.fillStyle = o2.color || '#11201a';
    ctx.font = (o2.weight || 700) + ' ' + (o2.size || 15) + 'px ' + FONT;
    ctx.fillText(String(str), x, y);
  };
  ctx.textBaseline = 'middle';

  let y = y0;
  const headH = 104;
  ctx.fillStyle = '#0b3d2e'; ctx.fillRect(0, y, W, headH);
  ctx.fillStyle = '#d9b45b'; ctx.fillRect(0, y + headH - 4, W, 4);
  T(S.name, W / 2, y + 40, { size: 30, weight: 800, color: '#f1d79b', align: 'center' });
  T('حساب: ' + g.name, W / 2, y + 76, { size: 17, weight: 700, color: '#c8dcd2', align: 'center' });
  y += headH + 28;

  T('فاتورة رقم #' + o.number, R, y, { size: 16, weight: 900, color: '#0b3d2e' });
  T(fmtDate(o.ts) + '  —  ' + fmtTime(o.ts), PAD, y, { size: 12.5, weight: 600, color: '#6c7b72', align: 'left', dir: 'ltr' });
  y += 24;
  T(orderMetaLine(o), R, y, { size: 12.5, weight: 700, color: '#6c7b72' });
  y += 18;
  ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = '#ded7c4'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(R, y); ctx.stroke(); ctx.restore();
  y += 22;

  T('الصنف', R, y, { size: 12, weight: 800, color: '#a3801f' });
  T('الكمية', 150, y, { size: 12, weight: 800, color: '#a3801f', align: 'center' });
  T('الإجمالي', PAD, y, { size: 12, weight: 800, color: '#a3801f', align: 'left' });
  y += 20;

  g.lines.forEach((l) => {
    T(l.name + (l.variant ? ' (' + l.variant + ')' : ''), R, y + 14, { size: 14.5, weight: 700 });
    T('×' + l.qty, 150, y + 14, { size: 13.5, weight: 800, color: '#0b3d2e', align: 'center', dir: 'ltr' });
    T(money(l.price * l.qty), PAD, y + 14, { size: 14.5, weight: 900, color: '#0b3d2e', align: 'left' });
    y += 30;
    ctx.save(); ctx.strokeStyle = '#eee7d6'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PAD, y - 6); ctx.lineTo(R, y - 6); ctx.stroke(); ctx.restore();
  });

  y += 16;
  const rows = [['المجموع الفرعي', money(g.sub)]];
  if (g.service) rows.push(['الخدمة (حصته)', money(g.service)]);
  if (g.delivery) rows.push(['التوصيل (حصته)', money(g.delivery)]);
  if (g.discount) rows.push(['الخصم (حصته)', '-' + money(g.discount)]);
  const boxH = rows.length * 28 + 16;
  roundRect(ctx, PAD, y, W - PAD * 2, boxH, 11, '#f8f5ec');
  let ty = y + 22;
  rows.forEach((r) => {
    T(r[0], R - 16, ty, { size: 13.5, weight: 700, color: '#33443b' });
    T(r[1], PAD + 16, ty, { size: 13.5, weight: 900, color: '#11201a', align: 'left', dir: 'ltr' });
    ty += 28;
  });
  y += boxH + 12;

  roundRect(ctx, PAD, y, W - PAD * 2, 52, 11, '#0b3d2e');
  T('إجمالي ' + g.name, R - 18, y + 26, { size: 15, weight: 800, color: '#f1d79b' });
  T(money(g.total) + ' ' + cur, PAD + 18, y + 26, { size: 21, weight: 900, color: '#f1d79b', align: 'left' });
  y += 52 + 20;

  T('جزء من فاتورة #' + o.number + ' — إجمالي الفاتورة ' + money(o.net) + ' ' + cur, W / 2, y, { size: 11.5, weight: 600, color: '#6c7b72', align: 'center' });
  y += 24;
  return y;
}

function perPersonCanvas(o) {
  const W = 820, GAP = 26;
  const groups = splitGroups(o);
  const scratch = document.createElement('canvas').getContext('2d');
  let y = 0;
  const offsets = [], heights = [];
  groups.forEach((g) => {
    const end = drawPersonBlock(scratch, o, g, W, y);
    offsets.push(y);
    heights.push(end - y);
    y = end + GAP;
  });
  const H = Math.max(1, y - GAP);
  const dpr = 2;
  const c = document.createElement('canvas');
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  groups.forEach((g, i) => {
    drawPersonBlock(ctx, o, g, W, offsets[i]);
    if (i < groups.length - 1) {
      ctx.fillStyle = '#eef2ef';
      ctx.fillRect(0, offsets[i] + heights[i], W, GAP);
    }
  });
  return c;
}

async function downloadPerPerson(o) {
  await ensureFonts();
  const blob = await canvasBlob(perPersonCanvas(o));
  if (!blob) { toast('مشكلة في توليد الصورة'); return; }
  downloadBlob(blob, 'فواتير-' + o.number + '.png');
  toast('تم تحميل فواتير الأفراد');
}

async function sharePerPerson(o) {
  await ensureFonts();
  const blob = await canvasBlob(perPersonCanvas(o));
  if (!blob) { toast('مشكلة في توليد الصورة'); return; }
  const file = new File([blob], 'فواتير-' + o.number + '.png', { type: 'image/png' });
  const groups = splitGroups(o);
  const text = 'فواتير ' + state.settings.name + ' — رقم #' + o.number + '\n' +
    groups.map((g) => g.name + ': ' + money(g.total) + ' ' + (o.currency || currency())).join('\n') +
    '\nالإجمالي: ' + money(o.net) + ' ' + (o.currency || currency());
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: text }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  downloadBlob(blob, 'فواتير-' + o.number + '.png');
  toast('نزّلنا صورة الفواتير — الصقها في واتساب');
  setTimeout(() => { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 800);
}


/* ===================== وضع العميل: اطلب لنفسك ===================== */
const WA_DEFAULT = '01202118509';

function isCustomerMode() {
  const p = new URLSearchParams(location.search);
  /* ?order=1 هو الرابط الرسمي. الروابط القديمة (?table=5 أو ?takeaway=1) بتفتح الشاشة نفسها وبتتجاهل القيمة. */
  return p.get('mode') === 'order' || p.has('order') || p.has('table') || p.has('takeaway');
}

function appBaseUrl() {
  const path = location.pathname.replace(/index\.html$/, '');
  return location.origin + path;
}

function waNumber(raw) {
  let d = String(raw || WA_DEFAULT).replace(/\D/g, '');
  if (d.indexOf('00') === 0) d = d.slice(2);
  if (d.charAt(0) === '0') d = '20' + d.slice(1);
  return d;
}

let cust = null;
let custLastUrl = '';

function saveCust() {
  try { sessionStorage.setItem('wameen_cust', JSON.stringify(cust)); } catch (e) { }
}

function initCustomer() {
  const p = new URLSearchParams(location.search);
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem('wameen_cust') || 'null'); } catch (e) { saved = null; }
  cust = (saved && Array.isArray(saved.lines)) ? saved : { name: '', lines: [] };
  cust.name = cust.name || '';
  cust.lines = Array.isArray(cust.lines) ? cust.lines : [];

  document.body.classList.add('cust-mode');
  const appEl = $('#app');
  if (appEl) appEl.style.display = 'none';
  $('#customerApp').hidden = false;
  $('#custBrand').textContent = state.settings.name;

  if (window.Cloud) { Cloud.init(); Cloud.onConnection = updateNetChip; updateNetChip(); }

  const bd = document.createElement('div');
  bd.className = 'backdrop';
  bd.id = 'backdrop';
  document.body.appendChild(bd);
  bd.addEventListener('click', closeCustSheet);

  $('#custNameInput').value = cust.name || '';

  $('#custNameInput').addEventListener('input', (e) => {
    cust.name = e.target.value;
    e.target.classList.remove('bad');
    saveCust();
  });

  renderCustChips();
  renderCustMenu('');
  renderCustCart();

  $('#custBarOpen').addEventListener('click', openCustSheet);
  $('#custBarBtn').addEventListener('click', openCustSheet);
  $('#custSheetClose').addEventListener('click', closeCustSheet);
  $('#btnSendOrder').addEventListener('click', sendCustomerOrder);
  $('#custNewOrder').addEventListener('click', resetCustomer);
  $('#custWaAgain').addEventListener('click', () => { if (custLastUrl) window.open(custLastUrl, '_blank'); });

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { }); });
  }
}

function renderCustChips() {
  const wrap = $('#custChips');
  if (!wrap) return;
  wrap.innerHTML = '';
  state.sections.forEach((sec, i) => {
    if (!state.items.some((it) => it.sec === sec.id)) return;
    const b = document.createElement('button');
    b.className = 'chip-btn' + (i === 0 ? ' active' : '');
    b.textContent = sec.name;
    b.addEventListener('click', () => {
      const t = document.getElementById('csec-' + sec.id);
      if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $$('#custChips .chip-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
    wrap.appendChild(b);
  });
}

function custQty(itemId, vi) {
  return cust.lines.filter((l) => l.itemId === itemId && l.vi === vi).reduce((a, l) => a + l.qty, 0);
}

function renderCustMenu() {
  const wrap = $('#custMenu');
  if (!wrap) return;
  wrap.innerHTML = '';
  state.sections.forEach((sec) => {
    const items = state.items.filter((it) => it.sec === sec.id);
    if (!items.length) return;
    const block = document.createElement('section');
    block.className = 'sec-block';
    block.id = 'csec-' + sec.id;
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
        b.innerHTML = '<span class="i-qty" hidden></span>' +
          '<span class="i-name">' + esc(it.name) + '</span>' +
          '<span class="i-foot">' +
          (v.label ? '<span class="i-var">' + esc(v.label) + '</span>' : '<span></span>') +
          '<span class="i-price">' + money(v.price) + '<small>' + esc(currency()) + '</small></span>' +
          '</span>';
        b.addEventListener('click', () => custAdd(it.id, vi));
        grid.appendChild(b);
      });
    });
    block.appendChild(grid);
    wrap.appendChild(block);
  });
  syncCustBadges();
}

function syncCustBadges() {
  $$('#custMenu .item-btn').forEach((b) => {
    const n = custQty(b.dataset.item, Number(b.dataset.vi));
    const badge = b.querySelector('.i-qty');
    if (n > 0) { badge.hidden = false; badge.textContent = n; b.classList.add('in-cart'); }
    else { badge.hidden = true; b.classList.remove('in-cart'); }
  });
}

function custAdd(itemId, vi) {
  const it = itemById(itemId);
  if (!it) return;
  const price = vi === 1 ? num(it.p2) : num(it.p1);
  const variant = vi === 1 ? (it.l2 || '') : (it.l1 || '');
  const found = cust.lines.find((l) => l.itemId === itemId && l.vi === vi);
  if (found) found.qty += 1;
  else cust.lines.push({ itemId: it.id, vi, name: it.full || it.name, variant, price, qty: 1, note: '', personId: null });
  saveCust();
  syncCustBadges();
  renderCustCart();
  if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { } }
}

function custSubtotal() {
  return r2(cust.lines.reduce((a, l) => a + l.price * l.qty, 0));
}

function renderCustCart() {
  const wrap = $('#custLines');
  if (!wrap) return;
  if (!cust.lines.length) {
    wrap.innerHTML = '<div class="cart-empty">طلبك فاضي — اختار من المنيو</div>';
  } else {
    wrap.innerHTML = '';
    cust.lines.forEach((l, idx) => {
      const row = document.createElement('div');
      row.className = 'line';
      row.innerHTML =
        '<div class="line-main">' +
        '<div class="line-name">' + esc(l.name) + (l.variant ? ' <span class="v">' + esc(l.variant) + '</span>' : '') + '</div>' +
        '<div class="line-price">' + money(l.price) + ' × ' + l.qty + '</div>' +
        '</div>' +
        '<div class="qty">' +
        '<button data-act="minus" aria-label="تقليل">−</button>' +
        '<span>' + l.qty + '</span>' +
        '<button data-act="plus" aria-label="زيادة">+</button>' +
        '</div>' +
        '<div class="line-total">' + money(l.price * l.qty) + '</div>' +
        '<div class="line-btns"><button class="mini-btn danger" data-act="del" aria-label="حذف"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button></div>';
      row.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'plus') l.qty += 1;
        else if (act === 'minus') { l.qty -= 1; if (l.qty <= 0) cust.lines.splice(idx, 1); }
        else if (act === 'del') cust.lines.splice(idx, 1);
        saveCust();
        syncCustBadges();
        renderCustCart();
      });
      wrap.appendChild(row);
    });
  }
  const sub = custSubtotal();
  $('#custSub').textContent = moneyC(sub);
  $('#custNet').textContent = moneyC(sub);
  const n = cust.lines.reduce((a, l) => a + l.qty, 0);
  $('#custBarCount').textContent = n ? n + ' صنف' : 'طلبك فاضي';
  $('#custBarTotal').textContent = moneyC(sub);
  const who = $('#custWho');
  if (who) who.textContent = String(cust.name || '').trim() || 'اطلب لنفسك';
}

function openCustSheet() {
  $('#custSheet').classList.add('open');
  const bd = $('#backdrop');
  if (bd) bd.classList.add('show');
  document.body.style.overflow = 'hidden';
}

function closeCustSheet() {
  $('#custSheet').classList.remove('open');
  const bd = $('#backdrop');
  if (bd) bd.classList.remove('show');
  document.body.style.overflow = '';
}

function customerMessage(o) {
  const S = state.settings;
  const cur = o.currency || S.currency;
  let s = 'طلب جديد — ' + S.name + '\n';
  s += 'الاسم: ' + o.name + '\n';
  s += '------------------------\n';
  o.lines.forEach((l) => {
    s += l.qty + ' × ' + l.name + (l.variant ? ' (' + l.variant + ')' : '') + ' = ' + money(l.price * l.qty) + '\n';
  });
  s += '------------------------\n';
  s += 'الإجمالي: ' + money(o.subtotal) + ' ' + cur + '\n';
  s += 'الوقت: ' + fmtDate(o.ts) + ' — ' + fmtTime(o.ts);
  return s;
}

function sendCustomerOrder() {
  if (!cust.lines.length) { openCustSheet(); toast('اختار أصناف الأول'); return; }
  if (!String(cust.name || '').trim()) {
    closeCustSheet();
    const i = $('#custNameInput');
    i.classList.add('bad');
    i.focus();
    toast('اكتب اسمك');
    return;
  }
  const order = {
    id: uid('in'),
    ts: Date.now(),
    name: String(cust.name).trim(),
    table: '',
    takeaway: false,
    lines: cust.lines.map((l) => ({ ...l })),
    subtotal: custSubtotal(),
    currency: currency()
  };

  // 1) الإرسال للسحابة (بتتخزن أوفلاين وبتتبعت أول ما النت يرجع)
  let cloudKey = null;
  if (window.Cloud) {
    if (!Cloud.ready) Cloud.init();
    if (Cloud.ready) {
      try {
        cloudKey = Cloud.send({
          type: 'dine',
          status: 'new',
          customer: order.name,
          total: order.subtotal,
          ts: order.ts,
          deviceId: Cloud.deviceId(),
          items: order.lines.map((l) => ({
            name: l.name + (l.variant ? ' (' + l.variant + ')' : ''),
            price: num(l.price),
            qty: num(l.qty) || 1,
            notes: String(l.note || '').slice(0, 200)
          }))
        });
        order.cloudId = cloudKey;
        order.id = cloudKey;
      } catch (e) { cloudKey = null; }
    }
  }

  // 2) نسخة محلية على نفس الجهاز (تشتغل حتى بدون نت)
  let st = null;
  try { st = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { st = null; }
  if (!st || !Array.isArray(st.items)) st = JSON.parse(JSON.stringify(state));
  st.incoming = Array.isArray(st.incoming) ? st.incoming : [];
  st.incoming.push(order);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (e) { console.warn('save failed', e); }
  state = st;

  // 3) واتساب كخطة بديلة (مش بيتبعت تلقائيًا إلا لو السحابة مش شغالة)
  const msg = customerMessage(order);
  const url = 'https://wa.me/' + waNumber(state.settings.whatsapp) + '?text=' + encodeURIComponent(msg);
  custLastUrl = url;
  const online = !!(window.Cloud && Cloud.ready && Cloud.online());
  const mode = cloudKey ? (online ? 'cloud' : 'queued') : 'wa';
  if (mode === 'wa') { try { window.open(url, '_blank'); } catch (e) { } }

  cust.lines = [];
  saveCust();
  syncCustBadges();
  renderCustCart();
  closeCustSheet();
  showCustSent(order, msg, mode);
}

function showCustSent(order, msg, mode) {
  let info = '';
  if (mode === 'cloud') {
    info = 'طلبك وصل للكاشير ✓ — باسم ' + order.name + '. هما شايفينه دلوقتي.';
  } else if (mode === 'queued') {
    info = 'طلبك اتسجل على جهازك باسم ' + order.name + ' وهيتحول للكاشير أول ما النت يرجع.';
  } else {
    info = 'طلبك اتسجل باسم ' + order.name + '. ابعته على واتساب عشان الكاشير يستلمه.';
  }
  $('#custSentInfo').textContent = info;
  $('#custSentMsg').textContent = msg;
  const wa = $('#custWaAgain');
  if (wa) wa.textContent = mode === 'cloud' ? 'إرسال نسخة على واتساب' : 'فتح واتساب';
  $('#custSent').hidden = false;
  updateNetChip();
}

function resetCustomer() {
  cust.lines = [];
  cust.name = '';
  saveCust();
  $('#custNameInput').value = '';
  $('#custSent').hidden = true;
  renderCustCart();
  syncCustBadges();
  window.scrollTo(0, 0);
}

/* ===================== طلبات العملاء (جانب الكاشير) ===================== */
/* ===================== المزامنة السحابية (Firebase) ===================== */
let cloudOrders = [];
let counterSynced = false;
const seenCloudIds = {};
let audioCtx = null;

function beep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = audioCtx || new AC();
    const t = audioCtx.currentTime;
    [0, 0.18, 0.36].forEach((d, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = i === 2 ? 1046 : 880;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.28, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t + d); o.stop(t + d + 0.18);
    });
    if (navigator.vibrate) navigator.vibrate([90, 60, 90]);
  } catch (e) { }
}

function updateNetChip() {
  const on = !!(window.Cloud && Cloud.ready && Cloud.online());
  const pend = (window.Cloud && Cloud.ready) ? Cloud.pending() : 0;
  const el = $('#netChip');
  if (el) {
    let txt = 'بدون مزامنة';
    if (window.Cloud && Cloud.ready) {
      txt = on ? 'متصل' : 'غير متصل';
      if (pend) txt += ' · ' + pend + ' في الانتظار';
    }
    el.textContent = txt;
    el.className = 'chip net-chip ' + (on ? 'on' : 'off');
    el.title = on ? 'متصل بسيرفر المطعم — الطلبات بتوصل لحظيًا' : 'غير متصل — الطلبات بتتخزن وبتتبعت لما النت يرجع';
  }
  const cb = $('#custNetChip');
  if (cb) {
    cb.textContent = on ? 'متصل' : (pend ? 'هيتبعت لما النت يرجع' : 'غير متصل');
    cb.className = 'chip net-chip ' + (on ? 'on' : 'off');
  }
}

function startCloudCashier() {
  if (!window.Cloud) { updateNetChip(); return; }
  Cloud.onConnection = updateNetChip;
  Cloud.onError = updateNetChip;
  if (!Cloud.init()) { updateNetChip(); return; }
  updateNetChip();
  Cloud.listen((list) => {
    if (!counterSynced && typeof Cloud.readCounter === 'function') {
      counterSynced = true;
      Cloud.readCounter().then((v) => {
        if (v && v + 1 > num(state.settings.counter)) {
          state.settings.counter = v + 1;
          saveNow();
          renderCart();
        }
      }).catch(() => { });
    }
    const now = Date.now();
    const fresh = list.filter((o) => o.status !== 'done' && o.status !== 'cancelled' && !seenCloudIds[o.id] &&
      (now - num(o.ts)) < 3 * 60 * 1000 && !consumedIncoming[o.id]);
    list.forEach((o) => { seenCloudIds[o.id] = true; });
    cloudOrders = list;
    renderIncoming();
    updateNetChip();
    if (fresh.length) {
      beep();
      toast(fresh.length === 1 ? ('طلب جديد من ' + (fresh[0].customer || 'عميل')) : (fresh.length + ' طلبات جديدة'));
      const card = $('#incomingCard');
      if (card) { card.classList.add('ic-flash'); setTimeout(() => card.classList.remove('ic-flash'), 2400); }
    }
  });
  setInterval(() => { if (document.visibilityState === 'visible') updateNetChip(); }, 20000);
}

function cloudToIncoming(c) {
  const items = Array.isArray(c.items) ? c.items : [];
  return {
    id: c.id,
    cloudId: c.id,
    ts: num(c.ts) || Date.now(),
    name: c.customer || 'عميل',
    table: c.table || '',
    takeaway: c.type === 'takeaway' || c.type === 'delivery',
    lines: items.map((i) => ({ name: i.name || '', price: num(i.price), qty: num(i.qty) || 1, note: i.notes || '' })),
    subtotal: num(c.total),
    currency: currency(),
    status: c.status || 'new'
  };
}

function incomingMerged() {
  const out = [];
  const seen = {};
  (state.incoming || []).forEach((o) => { if (o && !seen[o.id]) { seen[o.id] = 1; out.push(o); } });
  cloudOrders.forEach((c) => {
    if (seen[c.id]) return;
    seen[c.id] = 1;
    out.push(cloudToIncoming(c));
  });
  return out;
}

function updateIncomingBadge(n) {
  const b = $('#tabBadge');
  if (b) { b.textContent = n; b.hidden = !n; }
  const base = state.settings.name + ' — نظام الكاشير';
  document.title = (n ? '(' + n + ') ' : '') + base;
}

function renderIncoming() {
  const card = $('#incomingCard');
  if (!card) return;
  const all = incomingMerged().sort((a, b) => b.ts - a.ts);
  const live = all.filter((o) => o.status !== 'done' && o.status !== 'cancelled');
  const done = all.filter((o) => o.status === 'done' && dayKey(o.ts) === todayKey());
  const canc = all.filter((o) => o.status === 'cancelled');
  updateIncomingBadge(live.length);
  card.hidden = !all.length;
  if (!all.length) return;
  $('#icCount').textContent = live.length;
  const wrap = $('#incomingList');
  wrap.innerHTML = '';

  const mkRow = (o, kind) => {
    const row = document.createElement('div');
    row.className = 'ic-row' + (kind === 'done' ? ' ic-done' : (kind === 'cancelled' ? ' ic-void' : (o.status === 'taken' ? ' ic-taken' : '')));
    const stTxt = kind === 'done' ? 'تم' : (kind === 'cancelled' ? 'ملغي' : (o.status === 'taken' ? 'قيد التنفيذ' : 'جديد'));
    row.innerHTML =
      '<div class="ic-main">' +
      '<div class="ic-name"><span class="ic-badge ' + kind + '">' + stTxt + '</span>' + esc(o.name) + '</div>' +
      '<div class="ic-sub">' + fmtTime(o.ts) + ' · ' + o.lines.length + ' صنف</div>' +
      '</div>' +
      '<div class="ic-total">' + money(o.subtotal) + '</div>' +
      (kind === 'live' ? '<button class="ic-open" type="button">فتح</button><button class="ic-x" type="button" aria-label="إلغاء">✕</button>' : '') +
      (kind === 'done' ? '<button class="ic-x" type="button" aria-label="إلغاء">✕</button>' : '') +
      (kind === 'cancelled' ? '<button class="ic-x" type="button" aria-label="حذف">✕</button>' : '');
    if (kind === 'live') {
      row.querySelector('.ic-open').addEventListener('click', () => openIncoming(o.id));
      row.querySelector('.ic-x').addEventListener('click', () => dismissIncoming(o.id));
    }
    if (kind === 'done') {
      row.querySelector('.ic-x').addEventListener('click', () => dismissIncoming(o.id));
    }
    if (kind === 'cancelled') {
      row.querySelector('.ic-x').addEventListener('click', () => deleteIncoming(o));
    }
    return row;
  };

  live.forEach((o) => wrap.appendChild(mkRow(o, 'live')));
  if (done.length) {
    const head = document.createElement('div');
    head.className = 'ic-done-head';
    head.textContent = 'تم اليوم (' + done.length + ')';
    wrap.appendChild(head);
    done.forEach((o) => wrap.appendChild(mkRow(o, 'done')));
  }
  if (canc.length) {
    const head = document.createElement('div');
    head.className = 'ic-done-head';
    head.textContent = 'ملغي (' + canc.length + ')';
    wrap.appendChild(head);
    canc.forEach((o) => wrap.appendChild(mkRow(o, 'cancelled')));
  }
}

function refreshIncoming() {
  try {
    const st = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (st && Array.isArray(st.incoming)) state.incoming = st.incoming;
  } catch (e) { }
  renderIncoming();
}

function openIncoming(id) {
  const o = incomingMerged().find((x) => x.id === id);
  if (!o) return;
  const doIt = () => {
    const d = newDraft(o.takeaway ? 'takeaway' : 'dine');
    d.table = o.table || '';
    d.name = o.name || '';
    d.lines = o.lines.map((l) => ({ ...l }));
    if (o.cloudId) { d.cloudId = o.cloudId; if (window.Cloud) Cloud.setStatus(o.cloudId, 'taken'); }
    state.draft = d;
    consumedIncoming[o.id] = true;
    state.incoming = (state.incoming || []).filter((x) => x.id !== id);
    saveNow();
    go('cashier');
    renderAll();
    openCart();
    toast('اتحمّل طلب ' + o.name + ' — عدّله أو اطبع الفاتورة');
  };
  if (draft().lines.length) {
    askConfirm('في طلب شغال في الكاشير. نستبدله بطلب ' + o.name + '؟', () => { closeModal('confirmModal'); doIt(); });
  } else doIt();
}

function dismissIncoming(id) {
  const o = incomingMerged().find((x) => x.id === id);
  if (!o) return;
  /* لو الطلب ده متسجل في السجل كفاتورة، الإلغاء بيتعمل من مكان واحد والتاني بيتظبط معاه */
  const ord = o.cloudId ? state.orders.find((x) => x.cloudId === o.cloudId) : null;
  if (ord && !isVoid(ord)) { askVoid(ord); return; }
  askConfirm('إلغاء طلب ' + o.name + ' (' + money(o.subtotal) + ' ' + currency() + ')؟ هيتشال من الوارد وبيفضل في قايمة «ملغي» لحد ما تحذفه.', () => {
    closeModal('confirmModal');
    consumedIncoming[o.id] = true;
    if (o.cloudId && window.Cloud) {
      Cloud.setStatus(o.cloudId, 'cancelled');
      patchCloudOrder(o.cloudId, 'cancelled');
    } else {
      state.incoming = (state.incoming || []).map((x) => (x.id === id ? Object.assign({}, x, { status: 'cancelled' }) : x));
    }
    saveNow();
    renderIncoming();
    toast('اتلغى الطلب');
  });
}

function deleteIncoming(o) {
  if (!o) return;
  const ord = o.cloudId ? state.orders.find((x) => x.cloudId === o.cloudId) : null;
  if (ord) { deleteOrder(ord); return; }
  askConfirm('حذف طلب ' + o.name + ' (' + money(o.subtotal) + ' ' + currency() + ') نهائيًا؟ الخطوة دي مش بترجع.', () => {
    closeModal('confirmModal');
    consumedIncoming[o.id] = true;
    if (o.cloudId && window.Cloud) Cloud.remove(o.cloudId);
    cloudOrders = cloudOrders.filter((c) => c.id !== o.cloudId);
    state.incoming = (state.incoming || []).filter((x) => x.id !== o.id);
    saveNow();
    renderIncoming();
    toast('اتحذف الطلب');
  });
}

/* ===================== رموز QR ===================== */
function qrCanvas(text, px) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const total = n + quiet * 2;
  const scale = Math.max(2, Math.floor(px / total));
  const size = total * scale;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#0b3d2e';
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (qr.isDark(r, col)) ctx.fillRect((col + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
  }
  return cv;
}

function qrTargets() {
  return [{ label: 'اطلب من موبايلك', big: 'اطلب من موبايلك', qs: '?order=1' }];
}

function makeQRs() {
  const grid = $('#qrGrid');
  if (!grid) return;
  const base = appBaseUrl();
  grid.innerHTML = '';
  const targets = qrTargets();
  grid.classList.toggle('single', targets.length === 1);
  targets.forEach((t) => {
    const url = base + t.qs;
    const card = document.createElement('div');
    card.className = 'qr-card';
    card.appendChild(qrCanvas(url, 260));
    const lab = document.createElement('div');
    lab.className = 'qr-label';
    lab.textContent = t.label;
    card.appendChild(lab);
    const u = document.createElement('div');
    u.className = 'qr-url';
    u.textContent = url;
    card.appendChild(u);
    grid.appendChild(card);
  });
}

function printQRs() {
  const base = appBaseUrl();
  const html = qrTargets().map((t) => {
    const url = base + t.qs;
    const cv = qrCanvas(url, 320);
    return '<div class="p-qr">' +
      '<div class="p-qr-name">' + esc(state.settings.name) + '</div>' +
      '<div class="p-qr-tbl">' + esc(t.big) + '</div>' +
      '<img src="' + cv.toDataURL('image/png') + '" alt="">' +
      '<div class="p-qr-hint">امسح الكود واطلب من موبايلك</div>' +
      '</div>';
  }).join('');
  $('#qrPrint').innerHTML = html;
  setTimeout(() => window.print(), 90);
}


/* ===================== قفل الكاشير (PIN) ===================== */
const PIN_KEY = 'wameen_pin_v1';
const IDLE_MS = 5 * 60 * 1000; /* قفل تلقائي بعد 5 دقايق سكون */
let lockMode = 'unlock';
let lockDone = null;
let idleTimer = null;
let isLocked = false;

function pinRead() {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_KEY) || 'null');
    return (v && v.hash && v.salt) ? v : null;
  } catch (e) { return null; }
}

function hexBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bufHex(buf) {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function pinHash(pin, saltHex, iter) {
  const rounds = iter || 120000;
  if (window.crypto && crypto.subtle && crypto.subtle.importKey) {
    const enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
      .then((key) => crypto.subtle.deriveBits({ name: 'PBKDF2', salt: hexBytes(saltHex), iterations: rounds, hash: 'SHA-256' }, key, 256))
      .then(bufHex);
  }
  /* بديل بسيط لو المتصفح مش بيدعم crypto.subtle (فتح على http مش آمن) */
  let h1 = 0x811c9dc5 >>> 0, h2 = 0x01000193 >>> 0;
  const s = saltHex + '|' + pin;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 ^ s.charCodeAt(i), 2654435761) >>> 0;
  }
  return Promise.resolve('fnv' + h1.toString(16) + h2.toString(16));
}

function pinSave(pin) {
  const salt = bufHex(crypto.getRandomValues(new Uint8Array(16)));
  return pinHash(pin, salt, 120000).then((hash) => {
    try { localStorage.setItem(PIN_KEY, JSON.stringify({ salt: salt, hash: hash, iter: 120000, ts: Date.now() })); } catch (e) { }
  });
}

function pinCheck(pin) {
  const rec = pinRead();
  if (!rec) return Promise.resolve(false);
  return pinHash(pin, rec.salt, rec.iter).then((h) => h === rec.hash);
}

function lockShow(mode) {
  lockMode = mode;
  isLocked = true;
  const box = $('#lockScreen');
  if (!box) return;
  box.hidden = false;
  const p1 = $('#lockPin'), p2 = $('#lockPin2'), err = $('#lockErr');
  const btn = $('#lockBtn'), forgot = $('#lockForgot'), reset = $('#lockReset'), cancel = $('#lockCancel'), note = $('#lockNote');
  p1.value = ''; p2.value = '';
  p1.classList.remove('bad'); p2.classList.remove('bad');
  err.hidden = true; err.textContent = '';
  if (mode === 'setup') {
    $('#lockTitle').textContent = 'قفل الكاشير';
    $('#lockSub').textContent = 'أول تشغيل: اختار رقم سري من 4 لـ 6 أرقام يحمي الكاشير';
    p2.hidden = false; btn.hidden = false; btn.textContent = 'حفظ الرقم';
    forgot.hidden = true; reset.hidden = true; cancel.hidden = true; note.hidden = true;
  } else if (mode === 'forgot') {
    $('#lockTitle').textContent = 'إعادة تعيين القفل';
    $('#lockSub').textContent = 'هيتشال الرقم السري من الجهاز وتختار رقم جديد';
    p1.hidden = true; p2.hidden = true; btn.hidden = true;
    forgot.hidden = true; reset.hidden = false; cancel.hidden = false; note.hidden = false;
  } else {
    $('#lockTitle').textContent = 'قفل الكاشير';
    $('#lockSub').textContent = 'ادخل الرقم السري عشان تفتح الكاشير';
    p1.hidden = false; p2.hidden = true; btn.hidden = false; btn.textContent = 'دخول';
    forgot.hidden = false; reset.hidden = true; cancel.hidden = true; note.hidden = true;
  }
  if (mode !== 'forgot') setTimeout(() => { try { p1.focus(); } catch (e) { } }, 60);
}

function lockHide() {
  isLocked = false;
  const box = $('#lockScreen');
  if (box) box.hidden = true;
  resetIdle();
}

function lockErr(msg) {
  const e = $('#lockErr');
  if (!e) return;
  e.textContent = msg;
  e.hidden = false;
  const p = $('#lockPin');
  if (p) { p.classList.add('bad'); try { p.focus(); } catch (er) { } }
}

function cashierGate(done) {
  lockDone = done;
  const rec = pinRead();
  lockShow(rec ? 'unlock' : 'setup');
}

function lockWire() {
  const lk = $('#lockNow');
  if (lk) { lk.hidden = false; lk.addEventListener('click', lockNow); }
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) => {
    document.addEventListener(ev, resetIdle, { passive: true });
  });
  resetIdle();
}

function resetIdle() {
  if (isLocked) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(lockNow, IDLE_MS);
}

function lockNow() {
  if (isLocked) return;
  clearTimeout(idleTimer);
  lockShow('unlock');
}

function lockSubmit() {
  const p1 = $('#lockPin'), p2 = $('#lockPin2');
  const v1 = (p1.value || '').replace(/\D/g, '');
  if (lockMode === 'setup') {
    const v2 = (p2.value || '').replace(/\D/g, '');
    if (v1.length < 4) { lockErr('الرقم لازم يكون 4 أرقام على الأقل'); return; }
    if (v1 !== v2) { lockErr('الرقمين مش متطابقين'); p2.value = ''; p2.classList.add('bad'); return; }
    pinSave(v1).then(() => {
      lockHide();
      if (typeof lockDone === 'function') { const d = lockDone; lockDone = null; d(); }
    });
    return;
  }
  if (lockMode === 'unlock') {
    if (!v1) { lockErr('ادخل الرقم السري'); return; }
    pinCheck(v1).then((ok) => {
      if (!ok) { lockErr('الرقم غلط، جرب تاني'); p1.value = ''; return; }
      lockHide();
      if (typeof lockDone === 'function') { const d = lockDone; lockDone = null; d(); }
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = $('#lockBtn'), p1 = $('#lockPin'), p2 = $('#lockPin2');
  if (btn) btn.addEventListener('click', lockSubmit);
  [p1, p2].forEach((el) => {
    if (!el) return;
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lockSubmit(); } });
    el.addEventListener('input', (e) => { e.target.value = (e.target.value || '').replace(/\D/g, ''); });
  });
  const forgot = $('#lockForgot');
  if (forgot) forgot.addEventListener('click', () => lockShow('forgot'));
  const cancel = $('#lockCancel');
  if (cancel) cancel.addEventListener('click', () => lockShow(pinRead() ? 'unlock' : 'setup'));
  const reset = $('#lockReset');
  if (reset) reset.addEventListener('click', () => {
    try { localStorage.removeItem(PIN_KEY); } catch (e) { }
    lockDone = lockDone || null;
    lockShow('setup');
    toast && toast('اتشال القفل، اختار رقم جديد');
  });
});

document.addEventListener('DOMContentLoaded', init);
