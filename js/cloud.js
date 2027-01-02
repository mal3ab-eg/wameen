/* =========================================================
   ومين الكشري — طبقة المزامنة السحابية (Firebase Realtime Database)
   الطلبات بتتكتب في /orders وبتوصل للكاشير لحظيًا.
   ========================================================= */
(function () {
  'use strict';

  var CFG = window.WAMEEN_FB || null;
  var OUTBOX_KEY = 'wameen_cloud_outbox_v1';
  var STATUS_KEY = 'wameen_cloud_status_v1';
  var REMOVE_KEY = 'wameen_cloud_remove_v1';
  var DEVICE_KEY = 'wameen_cloud_device_v1';
  var WINDOW_MS = 30 * 60 * 60 * 1000; /* آخر 30 ساعة */

  var db = null;
  var connected = false;
  var flushing = false;
  var authed = false;
  var listenStarted = false;
  var pendingListen = null;

  function lsJson(k, dflt) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

  function deviceId() {
    var d = null;
    try { d = localStorage.getItem(DEVICE_KEY); } catch (e) { }
    if (!d) {
      d = 'dev-' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(DEVICE_KEY, d); } catch (e) { }
    }
    return d;
  }

  function outbox() { var o = lsJson(OUTBOX_KEY, []); return Array.isArray(o) ? o : []; }
  function statusQueue() { var o = lsJson(STATUS_KEY, {}); return (o && typeof o === 'object') ? o : {}; }
  function removeQueue() { var o = lsJson(REMOVE_KEY, []); return Array.isArray(o) ? o : []; }
  function dropOutbox(key) { lsSet(OUTBOX_KEY, outbox().filter(function (e) { return e.key !== key; })); }

  var API = {
    ready: false,
    error: '',
    listenError: '',
    onConnection: null,
    onOrders: null,

    deviceId: deviceId,
    online: function () { return connected; },
    pending: function () { return outbox().length + Object.keys(statusQueue()).length + removeQueue().length; },

    init: function () {
      if (API.ready) return true;
      if (!CFG || !window.firebase || !window.firebase.database) { API.error = 'sdk'; return false; }
      try {
        try { firebase.app(); } catch (e) { firebase.initializeApp(CFG); }
        db = firebase.database();
        API.ready = true;
        startAuth();
        db.ref('.info/connected').on('value', function (snap) {
          var was = connected;
          connected = !!snap.val();
          if (typeof API.onConnection === 'function') API.onConnection(connected);
          if (connected) {
            API.flush();
            if (!was && typeof API.onReconnect === 'function') API.onReconnect();
          }
        });
        setTimeout(function () { API.flush(); }, 600);
        setInterval(function () { API.flush(); }, 15000);
        window.addEventListener('online', function () { setTimeout(function () { API.flush(); }, 600); });
        return true;
      } catch (e) {
        API.error = String((e && e.message) || e);
        API.ready = false;
        return false;
      }
    },

    /* استماع لحظي لكل طلبات آخر 30 ساعة */
    authed: function () { return authed; },

    listen: function (cb) {
      if (!API.ready || !db) return;
      pendingListen = cb;
      if (authed) startListen();
    },

    _attach: function () {
      var cb = pendingListen;
      API.onOrders = cb;
      db.ref('orders').orderByChild('ts').startAt(Date.now() - WINDOW_MS).on('value', function (snap) {
        var list = [];
        snap.forEach(function (child) {
          var v = child.val() || {};
          v.id = child.key;
          list.push(v);
        });
        list.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        if (typeof API.onOrders === 'function') API.onOrders(list);
      }, function (err) {
        API.listenError = String((err && err.message) || err);
        if (typeof API.onError === 'function') API.onError(API.listenError);
      });
    },

    /* إرسال طلب: بيتسجل في الطابور الأول (يشتغل أوفلاين) وبعدين بيتبعت */
    send: function (payload) {
      var key = null;
      if (API.ready && db) {
        try { key = db.ref('orders').push().key; } catch (e) { key = null; }
      }
      if (!key) key = 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var list = outbox();
      list.push({ key: key, payload: payload, ts: Date.now() });
      lsSet(OUTBOX_KEY, list);
      API.flush();
      return key;
    },

    setStatus: function (id, status) {
      if (!id) return;
      var q = statusQueue();
      q[id] = status;
      lsSet(STATUS_KEY, q);
      API.flush();
    },

    /* حذف طلب واحد من السحابة (القواعد بتسمح بالحذف للطلبات الملغية بس) */
    remove: function (id) {
      if (!id) return;
      var list = removeQueue();
      if (list.indexOf(id) === -1) list.push(id);
      lsSet(REMOVE_KEY, list);
      API.flush();
    },

    /* رقم فاتورة جديد من عداد واحد في السحابة — معاملة ذرّية بتمنع تكرار الأرقام بين الأجهزة */
    nextNumber: function (localMax) {
      return new Promise(function (resolve, reject) {
        if (!API.ready || !db || !connected || !authed) { reject(new Error('offline')); return; }
        var floor = Math.max(0, Number(localMax) || 0);
        db.ref('meta/counter').transaction(function (cur) {
          var base = (typeof cur === 'number' && isFinite(cur)) ? cur : 1001;
          return Math.max(base, floor) + 1;
        }, function (err, committed, snap) {
          if (err || !committed || !snap) { reject(err || new Error('counter')); return; }
          var v = Number(snap.val());
          if (!isFinite(v) || v <= 0) { reject(new Error('counter')); return; }
          resolve(v);
        });
      });
    },

    /* آخر رقم اتاخد في السحابة — عشان شاشة الكاشير تعرض الرقم الحقيقي الجاي */
    readCounter: function () {
      return new Promise(function (resolve, reject) {
        if (!API.ready || !db || !authed) { reject(new Error('offline')); return; }
        db.ref('meta/counter').once('value').then(function (snap) {
          var v = Number(snap.val());
          resolve(isFinite(v) && v > 0 ? v : 0);
        }).catch(reject);
      });
    },

    flush: function () {
      if (!API.ready || !db || !connected || !authed || flushing) return;
      var sends = outbox();
      var stat = statusQueue();
      var dels = removeQueue();
      var ids = Object.keys(stat);
      if (!sends.length && !ids.length && !dels.length) return;
      flushing = true;

      var jobs = [];
      sends.forEach(function (entry) {
        jobs.push(db.ref('orders/' + entry.key).set(entry.payload).then(function () {
          dropOutbox(entry.key);
        }).catch(function () { }));
      });
      ids.forEach(function (id) {
        var val = stat[id];
        jobs.push(db.ref('orders/' + id + '/status').set(val).then(function () {
          var q = statusQueue();
          if (q[id] === val) { delete q[id]; lsSet(STATUS_KEY, q); }
        }).catch(function () { }));
      });
      dels.forEach(function (id) {
        jobs.push(db.ref('orders/' + id).remove().then(function () {
          lsSet(REMOVE_KEY, removeQueue().filter(function (x) { return x !== id; }));
        }).catch(function () { }));
      });

      Promise.all(jobs).then(function () { flushing = false; })
        .catch(function () { flushing = false; });
    }
  };

  /* ====== دخول مجهول قبل أي قراءة أو كتابة (قواعد الأمان بتطلب auth) ====== */
  function startAuth() {
    if (!window.firebase.auth) { API.authError = 'auth-sdk'; return; }
    var a = firebase.auth();
    a.onAuthStateChanged(function (u) {
      if (u) {
        authed = true;
        API.authError = '';
        startListen();
        API.flush();
        if (typeof API.onConnection === 'function') API.onConnection(connected);
      } else {
        authed = false;
        a.signInAnonymously().catch(function (e) {
          API.authError = String((e && e.code) || (e && e.message) || e);
        });
      }
    });
    a.signInAnonymously().catch(function (e) {
      API.authError = String((e && e.code) || (e && e.message) || e);
    });
  }

  function startListen() {
    if (listenStarted || !pendingListen || !db) return;
    listenStarted = true;
    API._attach();
  }

  window.Cloud = API;
})();
