/* global window, navigator, localStorage, crypto, indexedDB, TextEncoder */
/* NexStock Phase 9.1 - 9.9 Browser, Mobile PWA & Tauri IPC Persistent Offline Client */
(function (global) {
  'use strict';

  const DB_NAME = 'nexstock_offline_v1';
  const DB_VERSION = 3;
  const STORES = {
    DEVICE: 'device_context',
    SNAPSHOTS: 'branch_snapshots',
    DRAFTS: 'draft_carts',
    INVOICES: 'local_invoices',
    OUTBOX: 'sync_outbox',
    SHIFTS: 'local_shifts',
    MOVEMENTS: 'local_movements',
    TRANSFERS: 'local_transfers',
    WASTE_DRAFTS: 'local_waste_drafts',
    CONFLICTS: 'local_conflicts',
    RECOVERY: 'recovery_meta',
  };

  function detectClientPlatform() {
    if (typeof window !== 'undefined' && (window.__TAURI_INTERNALS__ || window.__TAURI__)) {
      return 'TAURI_DESKTOP';
    }
    if (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) {
      return 'MOBILE_PWA';
    }
    return 'MOBILE_PWA';
  }

  function hasTauriIpc() {
    return Boolean(
      typeof window !== 'undefined' &&
        window.__TAURI_INTERNALS__ &&
        typeof window.__TAURI_INTERNALS__.invoke === 'function',
    );
  }

  async function invokeTauri(cmd, args) {
    if (!hasTauriIpc()) return null;
    try {
      return await window.__TAURI_INTERNALS__.invoke(cmd, args || {});
    } catch {
      return null;
    }
  }

  async function invokeTauriStrict(cmd, args) {
    if (!hasTauriIpc()) return null;
    return window.__TAURI_INTERNALS__.invoke(cmd, args || {});
  }

  function getOrCreateDeviceId() {
    const key = 'nexstock_device_id';
    try {
      let existing = localStorage.getItem(key);
      if (!existing) {
        existing = (typeof crypto !== 'undefined' && crypto.randomUUID)
          ? crypto.randomUUID()
          : '0192b600-0000-7000-8000-' + Date.now().toString(16).padStart(12, '0').slice(-12);
        localStorage.setItem(key, existing);
      }
      return existing;
    } catch {
      return '0192b600-0000-7000-8000-000000000001';
    }
  }

  function openIdb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(STORES.DEVICE)) {
          db.createObjectStore(STORES.DEVICE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.SNAPSHOTS)) {
          db.createObjectStore(STORES.SNAPSHOTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.DRAFTS)) {
          db.createObjectStore(STORES.DRAFTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.INVOICES)) {
          const s = db.createObjectStore(STORES.INVOICES, { keyPath: 'invoiceId' });
          s.createIndex('byTenantBranch', ['tenantId', 'branchId'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.OUTBOX)) {
          const o = db.createObjectStore(STORES.OUTBOX, { keyPath: 'commandId' });
          o.createIndex('byTenant', 'tenantId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.SHIFTS)) {
          db.createObjectStore(STORES.SHIFTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.MOVEMENTS)) {
          const m = db.createObjectStore(STORES.MOVEMENTS, { keyPath: 'id' });
          m.createIndex('byTenantBranch', ['tenantId', 'branchId'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.TRANSFERS)) {
          const t = db.createObjectStore(STORES.TRANSFERS, { keyPath: 'id' });
          t.createIndex('byTenantBranch', ['tenantId', 'branchId'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.WASTE_DRAFTS)) {
          const w = db.createObjectStore(STORES.WASTE_DRAFTS, { keyPath: 'id' });
          w.createIndex('byTenantBranch', ['tenantId', 'branchId'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.CONFLICTS)) {
          const c = db.createObjectStore(STORES.CONFLICTS, { keyPath: 'id' });
          c.createIndex('byTenantBranch', ['tenantId', 'branchId'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.RECOVERY)) {
          db.createObjectStore(STORES.RECOVERY, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }

  async function idbGet(storeName, key) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, value) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbDelete(storeName, key) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGetAllByTenantBranch(storeName, tenantId, branchId) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result || []).filter((x) =>
          x.tenantId === tenantId && (!branchId || x.branchId === branchId),
        );
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  function snapshotKey(tenantId, branchId) {
    return `${tenantId}::${branchId}`;
  }

  async function bindDeviceSession(ctx) {
    const record = {
      id: 'active',
      deviceId: ctx.deviceId || getOrCreateDeviceId(),
      tenantId: ctx.tenantId,
      branchId: ctx.branchId,
      branchCode: ctx.branchCode || '',
      branchName: ctx.branchName || '',
      warehouseId: ctx.warehouseId,
      registerId: ctx.registerId || null,
      actorUserId: ctx.actorUserId || '',
      roleCodes: Array.isArray(ctx.roleCodes) ? ctx.roleCodes : [],
      permissions: Array.isArray(ctx.permissions) ? ctx.permissions : [],
      allLocationsAccess: Boolean(ctx.allLocationsAccess),
      allowedBranchIds: Array.isArray(ctx.allowedBranchIds) ? ctx.allowedBranchIds : [],
      clientPlatform: detectClientPlatform(),
      enrolledAt: ctx.enrolledAt || new Date().toISOString(),
      offlineAuthExpiresAt: ctx.offlineAuthExpiresAt || new Date(Date.now() + 24 * 3600_000).toISOString(),
      ...(ctx.subscriptionSnapshot ? { subscriptionSnapshot: ctx.subscriptionSnapshot } : {}),
    };
    await idbPut(STORES.DEVICE, record);
    return record;
  }

  async function getDeviceContext() {
    return idbGet(STORES.DEVICE, 'active');
  }

  async function assertAuthorizedOfflineScope(tenantId, branchId, requiredPermission, isWriteOperation = false, extraFeatureKey = null) {
    const dev = await getDeviceContext();
    if (!dev) return null;
    if (dev.securityStatus === 'REVOKED') {
      throw new Error(dev.revokedReason || 'Device authorization revoked. Pending local records are preserved read-only.');
    }
    if (dev.tenantId !== tenantId) {
      throw new Error(`Offline tenant isolation denied (${tenantId} vs ${dev.tenantId})`);
    }
    const isOfflineNow =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      Boolean(typeof global !== 'undefined' && global.state && global.state.forceOfflineMode);
    if (isOfflineNow && dev.offlineAuthExpiresAt) {
      const expMs = Date.parse(dev.offlineAuthExpiresAt);
      if (Number.isFinite(expMs) && Date.now() > expMs) {
        throw new Error('OFFLINE_AUTH_EXPIRED: Offline authorization window has expired. Connect to the internet to re-authenticate.');
      }
    }
    if (!dev.allLocationsAccess && Array.isArray(dev.allowedBranchIds) && dev.allowedBranchIds.length > 0) {
      if (branchId && !dev.allowedBranchIds.includes(branchId)) {
        throw new Error(`Offline branch access denied for branch ${branchId}`);
      }
    }
    const reqPerms = Array.isArray(requiredPermission)
      ? requiredPermission.filter(Boolean)
      : (requiredPermission ? [requiredPermission] : []);
    if (reqPerms.length > 0 && !dev.roleCodes.includes('TENANT_OWNER') && !dev.roleCodes.includes('ORG_ADMIN')) {
      if (Array.isArray(dev.permissions) && dev.permissions.length > 0 && !reqPerms.some((p) => dev.permissions.includes(p))) {
        throw new Error(`Missing offline permission ${reqPerms.join(' or ')}`);
      }
    }
    const meta = await getSyncMetaState(tenantId);
    const snap = meta?.subscriptionState || dev.subscriptionSnapshot;
    if (snap) {
      if (snap.status === 'SUSPENDED' || snap.status === 'CANCELLED') {
        throw new Error(`Subscription is ${snap.status}. Pending local transactions remain preserved safely until restored.`);
      }
      if (isWriteOperation && (snap.isReadOnly || snap.status === 'READ_ONLY' || snap.status === 'EXPIRED' || snap.status === 'PAST_DUE')) {
        throw new Error(`Read-Only Mode (${snap.status}): New offline transactions are blocked. Renew your subscription to resume sales and stock adjustments.`);
      }
      if (isWriteOperation && snap.offlineEntitled === false) {
        throw new Error(`Offline POS & Inventory requires Pro or Enterprise plan (current plan: ${snap.planCode}).`);
      }
      if (isWriteOperation && isOfflineNow && detectClientPlatform() === 'TAURI_DESKTOP' && snap.features && snap.features.desktopOfflinePos === false) {
        throw new Error(`Desktop Offline POS requires an Enterprise (Scale) plan (current plan: ${snap.planCode}).`);
      }
      if (extraFeatureKey && snap.features && snap.features[extraFeatureKey] === false) {
        throw new Error(`Feature "${extraFeatureKey}" is not enabled on your current plan (${snap.planCode}).`);
      }
    }
    return dev;
  }

  async function ingestServerSnapshot(params) {
    const { tenantId, branchId, warehouseId, snapshot, clearPendingDeltas } = params;
    const prev = await idbGet(STORES.SNAPSHOTS, snapshotKey(tenantId, branchId));
    const prevDeltas = clearPendingDeltas ? {} : ((prev && prev.pendingStockDeltas) ? prev.pendingStockDeltas : {});
    const prevBatchDeltas = clearPendingDeltas ? {} : ((prev && prev.pendingBatchDeltas) ? prev.pendingBatchDeltas : {});

    const now = snapshot.syncedAt || new Date().toISOString();
    const record = {
      key: snapshotKey(tenantId, branchId),
      tenantId,
      branchId,
      warehouseId,
      currencyCode: snapshot.currencyCode || 'LKR',
      syncedAt: now,
      snapshotVersion: ((prev && prev.snapshotVersion) || 0) + 1,
      branding: snapshot.branding || null,
      policies: snapshot.policies || null,
      globalPrices: snapshot.globalPrices || [],
      branchOverrides: snapshot.branchOverrides || [],
      batches: snapshot.batches || [],
      categories: snapshot.categories || [],
      barcodes: snapshot.barcodes || [],
      unitConversions: snapshot.unitConversions || [],
      taxGroups: snapshot.taxGroups || [],
      taxRates: snapshot.taxRates || [],
      customers: snapshot.customers || [],
      branches: snapshot.branches || [],
      warehouses: snapshot.warehouses || [],
      registers: snapshot.registers || [],
      balances: snapshot.balances || [],
      serials: snapshot.serials || [],
      intakeLots: snapshot.intakeLots || [],
      deviceAuthorization: snapshot.deviceAuthorization || null,
      pendingStockDeltas: prevDeltas,
      pendingBatchDeltas: prevBatchDeltas,
      pendingIntakeDeltas: clearPendingDeltas ? {} : ((prev && prev.pendingIntakeDeltas) ? prev.pendingIntakeDeltas : {}),
    };

    await idbPut(STORES.SNAPSHOTS, record);

    if (snapshot.subscriptionState) {
      await saveSyncMetaState(tenantId, {
        subscriptionState: snapshot.subscriptionState,
      });
    }

    if (snapshot.deviceAuthorization) {
      await bindDeviceSession({
        tenantId,
        branchId,
        warehouseId,
        actorUserId: snapshot.deviceAuthorization.actorUserId,
        roleCodes: snapshot.deviceAuthorization.roleCodes,
        permissions: snapshot.deviceAuthorization.permissions,
        allLocationsAccess: snapshot.deviceAuthorization.allLocationsAccess,
        allowedBranchIds: snapshot.deviceAuthorization.allowedBranchIds,
        offlineAuthExpiresAt: new Date(
          Date.now() + (snapshot.deviceAuthorization.offlineAuthTtlHours || 24) * 3600_000,
        ).toISOString(),
        subscriptionSnapshot: snapshot.subscriptionState || null,
      });
    }

    if (hasTauriIpc()) {
      await invokeTauri('desktop_save_sync_snapshot', {
        req: {
          tenantId,
          branchId: branchId || null,
          warehouseId: warehouseId || null,
          deviceId: getOrCreateDeviceId(),
          currencyCode: record.currencyCode,
          syncedAt: now,
          clearPendingDeltas: Boolean(clearPendingDeltas),
          branding: snapshot.branding || null,
          policies: snapshot.policies || null,
          globalPrices: snapshot.globalPrices || [],
          branchOverrides: snapshot.branchOverrides || [],
          batches: snapshot.batches || [],
          categories: snapshot.categories || [],
          barcodes: snapshot.barcodes || [],
          unitConversions: snapshot.unitConversions || [],
          intakeLots: snapshot.intakeLots || [],
          taxGroups: snapshot.taxGroups || [],
          taxRates: snapshot.taxRates || [],
          customers: snapshot.customers || [],
          branches: snapshot.branches || [],
          warehouses: snapshot.warehouses || [],
          registers: snapshot.registers || [],
          balances: snapshot.balances || [],
          serials: snapshot.serials || [],
          deviceAuthorization: snapshot.deviceAuthorization || null,
          subscriptionState: snapshot.subscriptionState || null,
        },
      });
    }

    return {
      syncedAt: now,
      snapshotVersion: record.snapshotVersion,
      productsCount: record.globalPrices.length,
      customersCount: record.customers.length,
      batchesCount: record.batches.length,
    };
  }

  async function getSnapshot(tenantId, branchId) {
    return idbGet(STORES.SNAPSHOTS, snapshotKey(tenantId, branchId));
  }

  async function getDataFreshness(tenantId, branchId) {
    const snap = await getSnapshot(tenantId, branchId);
    const outbox = await listOutboxCommands(tenantId);
    const pendingCount = outbox.filter((x) => x.status === 'PENDING' || x.status === 'IN_FLIGHT').length;
    const syncedAt = snap ? snap.syncedAt : null;
    const isStale = !syncedAt || (Date.now() - Date.parse(syncedAt)) > 12 * 3600_000;
    return {
      hasSnapshot: Boolean(snap),
      syncedAt,
      snapshotVersion: snap ? snap.snapshotVersion : 0,
      isStale,
      pendingOutboxCount: pendingCount,
      counts: {
        products: snap ? (snap.globalPrices || []).length : 0,
        categories: snap ? (snap.categories || []).length : 0,
        customers: snap ? (snap.customers || []).length : 0,
        batches: snap ? (snap.batches || []).length : 0,
      },
    };
  }

  async function getPosProductsOffline(tenantId, branchId, warehouseId) {
    await assertAuthorizedOfflineScope(
      tenantId,
      branchId,
      ['pos:sale:create', 'inv:waste:create', 'inv:movement:read', 'cat:product:read'],
      false,
    );
    const snap = await getSnapshot(tenantId, branchId);
    if (!snap) return { products: [], categories: [], batches: [], taxRates: [], customers: [] };

    const overrides = new Map();
    for (const ov of (snap.branchOverrides || [])) {
      if (ov.branchId === branchId && ov.isActive) overrides.set(ov.productId, ov);
    }
    const balMap = new Map();
    for (const b of (snap.balances || [])) {
      if (b.warehouseId === warehouseId || !warehouseId) balMap.set(b.productId, b);
    }
    const bcByProd = new Map();
    for (const bc of (snap.barcodes || [])) {
      const list = bcByProd.get(bc.productId) || [];
      list.push(bc);
      bcByProd.set(bc.productId, list);
    }
    const convByProd = new Map();
    for (const uc of (snap.unitConversions || [])) {
      const list = convByProd.get(uc.productId) || [];
      list.push(uc);
      convByProd.set(uc.productId, list);
    }

    const deltas = snap.pendingStockDeltas || {};
    const products = (snap.globalPrices || []).map((p) => {
      const ov = overrides.get(p.productId);
      const bal = balMap.get(p.productId);
      const srvAvail = parseFloat(bal?.availableQty || '0') || 0;
      const pendingDelta = parseFloat(deltas[p.productId] || '0') || 0;
      const projAvail = Math.max(0, srvAvail + pendingDelta);
      const effPrice = ov ? ov.sellingPrice : p.sellingPrice;
      return {
        id: p.productId,
        sku: p.sku,
        name: p.name,
        categoryId: p.categoryId || null,
        baseUom: p.baseUom,
        priceUom: p.priceUom || p.baseUom,
        productQtyMode: p.productQtyMode || 'STANDARD',
        measurementCategory: p.measurementCategory || null,
        allowedSellingUoms: p.allowedSellingUoms || [p.baseUom],
        qtyDecimalPrecision: p.qtyDecimalPrecision || 0,
        sellingPrice: effPrice,
        retailPrice: effPrice,
        globalRetailPrice: p.sellingPrice,
        minSellingPrice: (ov && ov.minSellingPrice) || p.minSellingPrice || null,
        maxDiscountPct: (ov && ov.maxDiscountPct) || p.maxDiscountPct || null,
        trackingMode: p.trackingMode || 'NONE',
        allocationPolicy: p.allocationPolicy || 'FEFO',
        taxGroupId: p.taxGroupId || null,
        trackInventory: p.trackInventory !== false,
        availableQuantity: projAvail.toFixed(6),
        serverAvailableQuantity: srvAvail.toFixed(6),
        primaryBarcode: p.primaryBarcode || null,
        barcodes: bcByProd.get(p.productId) || [],
        unitConversions: convByProd.get(p.productId) || [],
      };
    });

    const bDeltas = snap.pendingBatchDeltas || {};
    const batches = (snap.batches || [])
      .filter((b) => !warehouseId || b.warehouseId === warehouseId)
      .map((b) => {
        const srvAvail = parseFloat(b.availableQuantity || '0') || 0;
        const delta = parseFloat(bDeltas[b.batchId] || '0') || 0;
        const proj = Math.max(0, srvAvail + delta);
        return {
          ...b,
          id: b.batchId,
          currentQuantity: proj.toFixed(6),
          reservedQuantity: '0.000000',
          availableQuantity: proj.toFixed(6),
        };
      });

    const iDeltas = snap.pendingIntakeDeltas || {};
    const intakeLots = (snap.intakeLots || [])
      .filter((lot) => !warehouseId || lot.warehouseId === warehouseId)
      .map((lot) => {
        const srvRem = parseFloat(lot.baseQtyRemaining || '0') || 0;
        const delta = parseFloat(iDeltas[lot.id] || '0') || 0;
        const proj = Math.max(0, srvRem + delta);
        return {
          ...lot,
          baseQtyRemaining: proj.toFixed(6),
        };
      });

    return {
      products,
      categories: snap.categories || [],
      batches,
      intakeLots,
      taxRates: snap.taxRates || [],
      customers: snap.customers || [],
      registers: snap.registers || [],
    };
  }

  function parseGs1BarcodeString(raw) {
    const clean = String(raw || '').trim();
    if (!clean) return null;
    const gsChar = String.fromCharCode(29);
    // Bracketed GS1 format e.g. (01)01234567890128(10)LOT123(21)SER001
    if (clean.includes('(01)')) {
      const m01 = clean.match(/\(01\)(\d{14})/);
      const extractAi = (tag) => {
        const idx = clean.indexOf(tag);
        if (idx === -1) return null;
        const rest = clean.slice(idx + tag.length);
        const end = rest.search(/[()]/);
        const rawVal = end >= 0 ? rest.slice(0, end) : rest;
        const gsIdx = rawVal.indexOf(gsChar);
        const cleanVal = gsIdx >= 0 ? rawVal.slice(0, gsIdx) : rawVal;
        return cleanVal || null;
      };
      if (m01) {
        return { gtin14: m01[1], batchNumber: extractAi('(10)'), serialNumber: extractAi('(21)') };
      }
    }
    // Unbracketed FNC1 GS1 format e.g. 010123456789012810LOT123<GS>21SER001
    if (clean.startsWith('01') && clean.length > 16 && /^\d{16}/.test(clean)) {
      const gtin14 = clean.slice(2, 16);
      let rest = clean.slice(16);
      if (rest.startsWith(gsChar)) rest = rest.slice(1);
      let batchNumber = null;
      let serialNumber = null;
      while (rest.length > 2) {
        const ai = rest.slice(0, 2);
        const body = rest.slice(2);
        const sepIdx = body.indexOf(gsChar);
        const val = sepIdx >= 0 ? body.slice(0, sepIdx) : body;
        rest = sepIdx >= 0 ? body.slice(sepIdx + 1) : '';
        if (ai === '10') batchNumber = val || null;
        else if (ai === '21') serialNumber = val || null;
        else break;
      }
      return { gtin14, batchNumber, serialNumber };
    }
    return null;
  }

  async function applyAuthoritativeStockUpdate(params) {
    const {
      tenantId,
      branchId,
      warehouseId,
      balanceAfterByProduct,
      batchAvailableAfterByBatch,
    } = params || {};
    if (!tenantId || !branchId) return;
    const snap = await getSnapshot(tenantId, branchId).catch(() => null);
    if (!snap) return;
    if (warehouseId && snap.warehouseId && snap.warehouseId !== warehouseId) {
      return;
    }

    let modified = false;
    if (balanceAfterByProduct && typeof balanceAfterByProduct === 'object') {
      const balByProd = new Map();
      if (Array.isArray(snap.balances)) {
        for (const b of snap.balances) balByProd.set(b.productId, b);
      }
      const gpByProd = new Map();
      if (Array.isArray(snap.globalPrices)) {
        for (const g of snap.globalPrices) gpByProd.set(g.id, g);
      }
      for (const [productId, rawQty] of Object.entries(balanceAfterByProduct)) {
        const numQty = parseFloat(String(rawQty ?? ''));
        if (!Number.isFinite(numQty)) continue;
        const cleanQty = Math.max(0, numQty).toFixed(6);
        const existingBal = balByProd.get(productId);
        if (existingBal) {
          existingBal.qtyOnHand = cleanQty;
          existingBal.availableQty = cleanQty;
        } else {
          if (!Array.isArray(snap.balances)) snap.balances = [];
          snap.balances.push({
            productId,
            warehouseId: warehouseId || snap.warehouseId || null,
            qtyOnHand: cleanQty,
            qtyReserved: '0.000000',
            availableQty: cleanQty,
          });
        }
        const gp = gpByProd.get(productId);
        if (gp && gp.availableQty != null) {
          gp.availableQty = cleanQty;
        }
        modified = true;
      }
    }

    if (batchAvailableAfterByBatch && typeof batchAvailableAfterByBatch === 'object' && Array.isArray(snap.batches)) {
      const batchById = new Map(snap.batches.map((b) => [b.id, b]));
      for (const [batchId, rawQty] of Object.entries(batchAvailableAfterByBatch)) {
        const b = batchById.get(batchId);
        if (!b) continue;
        const numQty = parseFloat(String(rawQty ?? ''));
        if (!Number.isFinite(numQty)) continue;
        const cleanQty = Math.max(0, numQty);
        b.currentQuantity = cleanQty.toFixed(6);
        if (cleanQty <= 1e-9) b.status = 'DEPLETED';
        modified = true;
      }
    }

    if (modified) {
      await idbPut(STORES.SNAPSHOTS, snap);
    }
  }

  async function resolveBarcodeOffline(tenantId, branchId, warehouseId, code) {
    const clean = String(code || '').trim();
    if (!clean) return null;
    const data = await getPosProductsOffline(tenantId, branchId, warehouseId);
    const snap = await getSnapshot(tenantId, branchId);
    const serials = (snap && Array.isArray(snap.serials)) ? snap.serials : [];
    const today = new Date().toISOString().slice(0, 10);

    // 0. Check direct serial number or serial internal barcode match
    const exactSerial = serials.find(
      (s) => s.serialNumber === clean || (s.internalBarcode && s.internalBarcode === clean),
    );
    if (exactSerial) {
      const prod = data.products.find((p) => p.id === exactSerial.productId);
      if (exactSerial.status !== 'AVAILABLE' && exactSerial.status !== 'IN_STOCK') {
        return { isBlocked: true, blockedReason: 'SERIAL_UNAVAILABLE', product: prod, message: `Serial ${exactSerial.serialNumber} is ${exactSerial.status} and cannot be sold.` };
      }
      return {
        isBlocked: false,
        product: prod,
        lockedSerial: exactSerial,
        resolvedSellingUom: prod?.baseUom || 'PCS',
        resolvedConversionFactorToBase: '1.000000',
        effectiveUnitPrice: prod?.retailPrice,
        priceSource: 'PRODUCT_FALLBACK',
      };
    }

    // 0b. Check GS1 (01) GTIN + (10) Batch + (21) Serial
    const gs1 = parseGs1BarcodeString(clean);
    if (gs1) {
      const gtinCandidates = [
        gs1.gtin14,
        gs1.gtin14.startsWith('0') ? gs1.gtin14.slice(1) : null,
        gs1.gtin14.startsWith('00') ? gs1.gtin14.slice(2) : null,
      ].filter(Boolean);
      const gs1Prod = data.products.find((p) =>
        gtinCandidates.includes(p.primaryBarcode) ||
        gtinCandidates.includes(p.sku) ||
        (Array.isArray(p.barcodes) && p.barcodes.some((bc) => gtinCandidates.includes(String(bc.barcode || bc)))),
      );
      if (gs1Prod) {
        if (gs1.serialNumber) {
          const gs1Ser = serials.find((s) => s.productId === gs1Prod.id && s.serialNumber === gs1.serialNumber);
          if (!gs1Ser || (gs1Ser.status !== 'AVAILABLE' && gs1Ser.status !== 'IN_STOCK')) {
            return { isBlocked: true, blockedReason: 'SERIAL_UNAVAILABLE', product: gs1Prod, message: `GS1 serial ${gs1.serialNumber} is unavailable.` };
          }
          return {
            isBlocked: false,
            product: gs1Prod,
            lockedSerial: gs1Ser,
            resolvedSellingUom: gs1Prod.baseUom || 'PCS',
            resolvedConversionFactorToBase: '1.000000',
            effectiveUnitPrice: gs1Prod.retailPrice,
            priceSource: 'PRODUCT_FALLBACK',
          };
        }
        if (gs1.batchNumber) {
          const gs1Batch = data.batches.find((b) => b.productId === gs1Prod.id && b.batchNumber === gs1.batchNumber);
          if (gs1Batch) {
            const isExpired = gs1Batch.status === 'EXPIRED' || (gs1Batch.expiryDate && gs1Batch.expiryDate < today);
            if (isExpired || gs1Batch.status !== 'ACTIVE' || parseFloat(gs1Batch.availableQuantity) <= 0) {
              return { isBlocked: true, blockedReason: isExpired ? 'BATCH_EXPIRED' : 'BATCH_DEPLETED', product: gs1Prod, message: `GS1 batch ${gs1Batch.batchNumber} cannot be sold.` };
            }
            return {
              isBlocked: false,
              product: gs1Prod,
              lockedBatch: gs1Batch,
              resolvedSellingUom: gs1Prod.baseUom || 'PCS',
              resolvedConversionFactorToBase: '1.000000',
              effectiveUnitPrice: (gs1Batch.batchPricingMode === 'EXPLICIT' && gs1Batch.sellingPrice) ? gs1Batch.sellingPrice : gs1Prod.retailPrice,
              priceSource: gs1Batch.batchPricingMode === 'EXPLICIT' ? 'BATCH_EXPLICIT' : 'PRODUCT_FALLBACK',
            };
          }
        }
        return {
          isBlocked: false,
          product: gs1Prod,
          resolvedSellingUom: gs1Prod.baseUom || 'PCS',
          resolvedConversionFactorToBase: '1.000000',
          availableQuantityTotal: gs1Prod.availableQuantity,
          effectiveUnitPrice: gs1Prod.retailPrice,
          priceSource: 'PRODUCT_FALLBACK',
        };
      }
    }

    const exactBatch = data.batches.find((b) => b.internalBarcode === clean);
    if (exactBatch) {
      const prod = data.products.find((p) => p.id === exactBatch.productId);
      const isExpired = exactBatch.status === 'EXPIRED' || (exactBatch.expiryDate && exactBatch.expiryDate < today);
      if (isExpired) {
        return { isBlocked: true, blockedReason: 'BATCH_EXPIRED', message: `Batch ${exactBatch.batchNumber} is expired (${exactBatch.expiryDate}) and cannot be sold.` };
      }
      if (exactBatch.status !== 'ACTIVE' || parseFloat(exactBatch.availableQuantity) <= 0) {
        return { isBlocked: true, blockedReason: 'BATCH_DEPLETED', message: `Batch ${exactBatch.batchNumber} has no sellable stock remaining.` };
      }
      return {
        isBlocked: false,
        product: prod,
        lockedBatch: exactBatch,
        resolvedSellingUom: prod?.baseUom || 'PCS',
        resolvedConversionFactorToBase: '1.000000',
        effectiveUnitPrice: (exactBatch.batchPricingMode === 'EXPLICIT' && exactBatch.sellingPrice) ? exactBatch.sellingPrice : prod?.retailPrice,
        priceSource: exactBatch.batchPricingMode === 'EXPLICIT' ? 'BATCH_EXPLICIT' : 'PRODUCT_FALLBACK',
      };
    }

    const lower = clean.toLowerCase();
    let matchedBarcodeEntry = null;
    const matchedProd = data.products.find((p) => {
      if (Array.isArray(p.barcodes)) {
        const bcMatch = p.barcodes.find((bc) => String(bc.barcode || bc).toLowerCase() === lower);
        if (bcMatch) {
          matchedBarcodeEntry = typeof bcMatch === 'object' ? bcMatch : null;
          return true;
        }
      }
      return (
        (p.sku && p.sku.toLowerCase() === lower) ||
        (p.primaryBarcode && p.primaryBarcode.toLowerCase() === lower)
      );
    });
    if (!matchedProd) return null;

    if (matchedBarcodeEntry && matchedBarcodeEntry.isActive === false) {
      return {
        isBlocked: true,
        blockedReason: 'BARCODE_INACTIVE',
        product: matchedProd,
        message: `Barcode "${clean}" is inactive and cannot be used in POS.`,
      };
    }

    const resolvedUom = String(matchedBarcodeEntry?.uomCode || matchedProd.baseUom || 'PCS').toUpperCase();
    const matchedConv = Array.isArray(matchedProd.unitConversions)
      ? matchedProd.unitConversions.find((u) => String(u.uomCode || '').toUpperCase() === resolvedUom)
      : null;
    const convFactorStr = resolvedUom === String(matchedProd.baseUom || 'PCS').toUpperCase()
      ? '1.000000'
      : (matchedBarcodeEntry?.conversionFactorToBase || matchedConv?.conversionFactorToBase || '1.000000');
    const convFactorNum = Math.max(0.000001, parseFloat(convFactorStr) || 1);

    if (matchedBarcodeEntry?.stockIntakeLotId) {
      const lot = (data.intakeLots || []).find((l) => l.id === matchedBarcodeEntry.stockIntakeLotId);
      if (!lot || lot.status !== 'ACTIVE' || (parseFloat(lot.baseQtyRemaining) || 0) < convFactorNum) {
        return {
          isBlocked: true,
          blockedReason: 'INTAKE_LOT_EXHAUSTED',
          product: matchedProd,
          message: `Stock intake lot ${lot?.intakeCode || matchedBarcodeEntry.stockIntakeLotId} is exhausted or unavailable in this warehouse.`,
        };
      }
      const baseUnitPrice = (lot.pricingMode === 'INTAKE_SPECIFIC' && lot.sellingPrice)
        ? parseFloat(lot.sellingPrice)
        : (parseFloat(matchedProd.retailPrice) || 0);
      const effPrice = matchedBarcodeEntry.sellingPriceOverride
        ? matchedBarcodeEntry.sellingPriceOverride
        : (resolvedUom !== String(matchedProd.baseUom || 'PCS').toUpperCase() && matchedConv?.sellingPrice
            ? matchedConv.sellingPrice
            : (baseUnitPrice * convFactorNum).toFixed(4));
      return {
        isBlocked: false,
        product: matchedProd,
        isExactIntakeLotLocked: true,
        exactIntakeLot: lot,
        matchedBarcode: matchedBarcodeEntry,
        resolvedSellingUom: resolvedUom,
        resolvedConversionFactorToBase: convFactorStr,
        availableQuantityTotal: lot.baseQtyRemaining,
        effectiveUnitPrice: effPrice,
        priceSource: (lot.pricingMode === 'INTAKE_SPECIFIC' && lot.sellingPrice) ? 'INTAKE_SPECIFIC' : 'PRODUCT_FALLBACK',
      };
    }

    const prodBatches = data.batches
      .filter((b) => b.productId === matchedProd.id && b.status === 'ACTIVE' && (!b.expiryDate || b.expiryDate >= today) && parseFloat(b.availableQuantity) > 0)
      .sort((a, b) => {
        if (matchedProd.allocationPolicy === 'FIFO') return String(a.receivedDate || '').localeCompare(String(b.receivedDate || ''));
        return String(a.expiryDate || '9999-12-31').localeCompare(String(b.expiryDate || '9999-12-31'));
      });

    const basePriceNum = parseFloat(prodBatches[0]?.sellingPrice || matchedProd.retailPrice || '0') || 0;
    const resolvedUnitPrice = matchedBarcodeEntry?.sellingPriceOverride
      ? matchedBarcodeEntry.sellingPriceOverride
      : (resolvedUom !== String(matchedProd.baseUom || 'PCS').toUpperCase() && matchedConv?.sellingPrice
          ? matchedConv.sellingPrice
          : (basePriceNum * convFactorNum).toFixed(4));

    return {
      isBlocked: false,
      product: matchedProd,
      fefoPreview: prodBatches,
      matchedBarcode: matchedBarcodeEntry,
      resolvedSellingUom: resolvedUom,
      resolvedConversionFactorToBase: convFactorStr,
      availableQuantityTotal: matchedProd.availableQuantity,
      effectiveUnitPrice: resolvedUnitPrice,
      priceSource: prodBatches[0]?.sellingPrice ? 'BATCH_EXPLICIT' : 'PRODUCT_FALLBACK',
    };
  }

  async function saveDraftCart(params) {
    const key = `${params.tenantId}::${params.branchId}::${params.userId}`;
    const record = {
      key,
      id: params.id || key,
      tenantId: params.tenantId,
      branchId: params.branchId,
      userId: params.userId,
      registerId: params.registerId || null,
      customerId: params.customerId || null,
      customerName: params.customerName || null,
      cart: Array.isArray(params.cart) ? params.cart : [],
      updatedAt: new Date().toISOString(),
    };
    await idbPut(STORES.DRAFTS, record);
    if (hasTauriIpc()) {
      await invokeTauri('desktop_save_draft_cart', {
        req: {
          id: record.id,
          tenantId: record.tenantId,
          branchId: record.branchId,
          userId: record.userId,
          registerId: record.registerId,
          customerId: record.customerId,
          customerName: record.customerName,
          cartLinesJson: JSON.stringify(record.cart),
          notes: null,
        },
      });
    }
    return record;
  }

  async function loadDraftCart(tenantId, branchId, userId) {
    const key = `${tenantId}::${branchId}::${userId}`;
    const rec = await idbGet(STORES.DRAFTS, key);
    if (rec && Array.isArray(rec.cart) && rec.cart.length > 0) return rec;
    if (hasTauriIpc()) {
      const tauriDraft = await invokeTauri('desktop_load_draft_cart', {
        tenantId,
        branchId,
        userId,
      });
      if (tauriDraft && tauriDraft.cartLinesJson) {
        try {
          return {
            key,
            id: tauriDraft.id,
            tenantId,
            branchId,
            userId,
            registerId: tauriDraft.registerId || null,
            customerId: tauriDraft.customerId || null,
            customerName: tauriDraft.customerName || null,
            cart: JSON.parse(tauriDraft.cartLinesJson),
            updatedAt: tauriDraft.updatedAt,
          };
        } catch {
          return rec || null;
        }
      }
    }
    return rec || null;
  }

  async function clearDraftCart(tenantId, branchId, userId) {
    await idbDelete(STORES.DRAFTS, `${tenantId}::${branchId}::${userId}`);
    if (hasTauriIpc()) {
      await invokeTauri('desktop_clear_draft_cart', { tenantId, branchId, userId });
    }
  }

  async function saveCachedShift(tenantId, branchId, shiftObj) {
    if (!tenantId || !branchId) return;
    await idbPut(STORES.SHIFTS, {
      key: snapshotKey(tenantId, branchId),
      tenantId,
      branchId,
      shift: shiftObj,
      updatedAt: new Date().toISOString(),
    });
  }

  async function loadCachedShift(tenantId, branchId) {
    const rec = await idbGet(STORES.SHIFTS, snapshotKey(tenantId, branchId));
    return rec ? rec.shift : null;
  }

  async function listOutboxCommands(tenantId) {
    const items = await idbGetAllByTenantBranch(STORES.OUTBOX, tenantId, null);
    if (hasTauriIpc()) {
      const sqlRows = await invokeTauri('desktop_list_outbox', { tenantId });
      if (Array.isArray(sqlRows) && sqlRows.length > 0) {
        const seen = new Set(items.map((x) => x.commandId));
        for (const r of sqlRows) {
          if (!seen.has(r.commandId)) {
            items.push(r);
          }
        }
      }
    }
    return items.sort((a, b) => (a.localSeq || 0) - (b.localSeq || 0));
  }

  async function listLocalInvoices(tenantId, branchId) {
    const items = await idbGetAllByTenantBranch(STORES.INVOICES, tenantId, branchId);
    if (hasTauriIpc()) {
      const sqlInvoices = await invokeTauri('desktop_list_local_invoices', { tenantId, branchId });
      if (Array.isArray(sqlInvoices) && sqlInvoices.length > 0) {
        const seen = new Set(items.map((x) => x.invoiceId || x.id));
        for (const si of sqlInvoices) {
          if (!seen.has(si.invoiceId)) {
            items.push({ id: si.invoiceId, branchId, tenantId, ...si });
          }
        }
      }
    }
    return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  const VALID_POS_ENTRY_SOURCES = new Set([
    'BARCODE_SCAN',
    'MANUAL',
    'MANUAL_WEIGHT',
    'SCALE_WEIGHT',
    'QUICK_PICK',
    'API',
  ]);

  function normalizePosEntrySource(rawSource) {
    const up = String(rawSource || 'MANUAL').trim().toUpperCase();
    if (VALID_POS_ENTRY_SOURCES.has(up)) return up;
    if (up === 'BARCODE') return 'BARCODE_SCAN';
    return 'MANUAL';
  }

  async function recordOfflineCashSale(params) {
    const {
      tenantId,
      branchId,
      warehouseId,
      registerId,
      shiftId,
      cashierUserId,
      currencyCode,
      customerId,
      customerName,
      lines,
      subtotalAmount,
      taxAmount,
      grandTotal,
      tenderedAmount,
      changeGiven,
      idempotencyKey,
    } = params;

    await assertAuthorizedOfflineScope(tenantId, branchId, 'pos:sale:create', true);
    const snap = await getSnapshot(tenantId, branchId).catch(() => null);
    const snapBranch = snap && Array.isArray(snap.branches)
      ? snap.branches.find((b) => b.id === branchId) || null
      : null;
    const now = new Date().toISOString();
    const invoiceId = idempotencyKey || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    const commandId = crypto.randomUUID ? crypto.randomUUID() : `${invoiceId}-cmd`;
    const invoiceNumber = `OFF-${invoiceId.replace(/-/g, '').slice(0, 10).toUpperCase()}`;
    const deviceId = getOrCreateDeviceId();

    const invoiceRecord = {
      id: invoiceId,
      invoiceId,
      tenantId,
      branchId,
      warehouseId,
      registerId,
      shiftId: shiftId || null,
      customerId: customerId || null,
      customerName: customerName || null,
      cashierUserId,
      shopDisplayName: params.shopDisplayName || snap?.branding?.shopDisplayName || null,
      branchName: params.branchName || snapBranch?.name || null,
      branchAddress: params.branchAddress || snapBranch?.address || null,
      branchPhone: params.branchPhone || snapBranch?.phone || null,
      branchCity: params.branchCity || snapBranch?.city || null,
      invoiceNumber,
      status: 'COMPLETED',
      syncState: 'PENDING_SYNC',
      serverConfirmed: false,
      outboxCommandId: commandId,
      currencyCode: currencyCode || 'LKR',
      subtotalAmount: Number(subtotalAmount).toFixed(4),
      taxAmount: Number(taxAmount).toFixed(4),
      grandTotal: Number(grandTotal).toFixed(4),
      totalPaid: Number(grandTotal).toFixed(4),
      changeGiven: Number(changeGiven).toFixed(4),
      lines,
      payments: [
        {
          paymentMethod: 'CASH',
          amount: Number(grandTotal).toFixed(4),
          tenderedAmount: Number(tenderedAmount).toFixed(4),
          changeAmount: Number(changeGiven).toFixed(4),
        },
      ],
      createdAt: now,
    };

    const existingOutbox = await listOutboxCommands(tenantId);
    const nextSeq = existingOutbox.reduce((max, x) => Math.max(max, x.localSeq || 0), 0) + 1;

    const outboxCmd = {
      localSeq: nextSeq,
      commandId,
      tenantId,
      branchId,
      deviceId,
      actorUserId: cashierUserId,
      commandType: 'POS_RECORD_SALE',
      schemaVersion: 1,
      occurredAt: now,
      status: 'PENDING',
      retryCount: 0,
      payload: {
        registerId,
        shiftId: shiftId || null,
        customerId: customerId || null,
        customerName: customerName || null,
        lines: lines.map((l) => ({
          productId: l.productId,
          ...(l.batchId ? { batchId: l.batchId } : {}),
          ...(l.serialId ? { serialId: l.serialId } : {}),
          ...(l.stockIntakeLotId ? { stockIntakeLotId: l.stockIntakeLotId } : {}),
          ...(l.scannedBarcode ? { scannedBarcode: l.scannedBarcode } : {}),
          quantity: String(l.quantity),
          uomCode: l.uomCode || 'PCS',
          entrySource: normalizePosEntrySource(l.entrySource),
          unitPrice: String(l.unitPrice || '0.0000'),
          ...(Number(l.discountAmount || 0) > 0 ? { discountAmount: String(l.discountAmount) } : {}),
          ...(Number(l.taxAmount || 0) > 0 ? { taxAmount: String(l.taxAmount) } : {}),
        })),
        payments: invoiceRecord.payments,
        offlineInvoiceNumber: invoiceNumber,
        validationPolicy: 'OPTION_A_SERVER_VALIDATION_ON_SYNC',
      },
    };

    if (hasTauriIpc()) {
      await invokeTauriStrict('desktop_queue_offline_sale', {
        req: {
          invoiceId,
          commandId,
          invoiceNumber,
          idempotencyKey: invoiceId,
          tenantId,
          branchId,
          warehouseId,
          registerId,
          shiftId: shiftId || '00000000-0000-0000-0000-000000000000',
          cashierUserId,
          deviceId,
          currencyCode: currencyCode || 'LKR',
          subtotalAmount: Number(subtotalAmount).toFixed(4),
          discountAmount: '0.0000',
          taxAmount: Number(taxAmount).toFixed(4),
          grandTotal: Number(grandTotal).toFixed(4),
          changeGiven: Number(changeGiven).toFixed(4),
          paymentMethod: 'CASH',
          tenderedAmount: Number(tenderedAmount).toFixed(4),
          customerId: customerId || null,
          customerName: customerName || null,
          notes: null,
          lines: lines.map((l) => ({
            lineId: l.id || null,
            productId: l.productId,
            sku: l.sku || '',
            productName: l.productName || '',
            batchId: l.batchId || null,
            serialId: l.serialId || null,
            stockIntakeLotId: l.stockIntakeLotId || null,
            uomCode: l.uomCode || 'PCS',
            quantity: String(l.quantity),
            normalizedBaseQty: l.normalizedBaseQty !== undefined && l.normalizedBaseQty !== null ? String(l.normalizedBaseQty) : null,
            conversionFactorToBase: l.conversionFactorToBase !== undefined && l.conversionFactorToBase !== null ? String(l.conversionFactorToBase) : null,
            unitPrice: String(l.unitPrice || '0.0000'),
            unitCostSnapshot: String(l.unitCostSnapshot || '0.0000'),
            discountAmount: String(l.discountAmount || '0.0000'),
            taxAmount: String(l.taxAmount || '0.0000'),
            lineTotal: String(l.lineTotal || '0.0000'),
            entrySource: normalizePosEntrySource(l.entrySource),
            scannedBarcode: l.scannedBarcode || null,
          })),
        },
      });
    }

    await idbPut(STORES.INVOICES, invoiceRecord);
    await idbPut(STORES.OUTBOX, outboxCmd);

    // Update local stock projection ONLY (preserving server quantities cleanly)
    if (snap) {
      snap.pendingStockDeltas = snap.pendingStockDeltas || {};
      snap.pendingBatchDeltas = snap.pendingBatchDeltas || {};
      snap.pendingIntakeDeltas = snap.pendingIntakeDeltas || {};
      for (const l of lines) {
        const delta = -(parseFloat(l.normalizedBaseQty ?? l.quantity ?? '0') || 0);
        if (delta < 0) {
          snap.pendingStockDeltas[l.productId] = ((parseFloat(snap.pendingStockDeltas[l.productId] || '0') || 0) + delta).toFixed(6);
          if (l.batchId) {
            snap.pendingBatchDeltas[l.batchId] = ((parseFloat(snap.pendingBatchDeltas[l.batchId] || '0') || 0) + delta).toFixed(6);
          }
          if (l.stockIntakeLotId) {
            snap.pendingIntakeDeltas[l.stockIntakeLotId] = ((parseFloat(snap.pendingIntakeDeltas[l.stockIntakeLotId] || '0') || 0) + delta).toFixed(6);
          }
        }
      }
      await idbPut(STORES.SNAPSHOTS, snap);
    }

    await clearDraftCart(tenantId, branchId, cashierUserId);
    return invoiceRecord;
  }

  let _syncInFlight = false;

  async function computeSha256Hex(text) {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return ('fnv1a_' + (hash >>> 0).toString(16).padStart(8, '0'));
  }

  async function getSerialsOffline(tenantId, branchId, warehouseId, query) {
    await assertAuthorizedOfflineScope(tenantId, branchId, 'inv:serial:read');
    const snap = await getSnapshot(tenantId, branchId);
    if (!snap || !Array.isArray(snap.serials)) return [];
    const q = String(query || '').trim().toUpperCase();
    return snap.serials.filter((s) => {
      if (warehouseId && s.warehouseId && s.warehouseId !== warehouseId) return false;
      if (q && !String(s.serialNumber || '').toUpperCase().includes(q)) return false;
      return true;
    });
  }

  async function getExpiryAlertsOffline(tenantId, branchId, warehouseId, withinDays = 30) {
    const data = await getPosProductsOffline(tenantId, branchId, warehouseId);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayMs = Date.parse(todayStr + 'T00:00:00.000Z');
    const prodById = new Map((data.products || []).map((p) => [p.id, p]));
    const alerts = [];
    for (const b of (data.batches || [])) {
      if (!b.expiryDate || parseFloat(b.availableQuantity || '0') <= 0) continue;
      const expStr = String(b.expiryDate).slice(0, 10);
      const expMs = Date.parse(expStr + 'T00:00:00.000Z');
      if (!Number.isFinite(expMs)) continue;
      const daysRemaining = Math.floor((expMs - todayMs) / 86400000);
      const prod = prodById.get(b.productId);
      if (expStr < todayStr || b.status === 'EXPIRED') {
        alerts.push({
          ...b,
          sku: prod?.sku || '',
          productName: prod?.name || 'Product',
          expiryDate: expStr,
          daysRemaining,
          alertLevel: 'EXPIRED',
        });
      } else if (daysRemaining <= withinDays) {
        alerts.push({
          ...b,
          sku: prod?.sku || '',
          productName: prod?.name || 'Product',
          expiryDate: expStr,
          daysRemaining,
          alertLevel: 'EXPIRING_SOON',
        });
      }
    }
    return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
  }

  async function recordOfflineStockAdjustment(params) {
    const {
      tenantId, branchId, warehouseId, userId, productId,
      movementType, quantity, batchId, serialId, reason, notes,
    } = params;
    await assertAuthorizedOfflineScope(tenantId, branchId, 'inv:movement:post', true);
    const qtyNum = parseFloat(String(quantity || '0'));
    if (!(qtyNum > 0)) throw new Error('Adjustment quantity must be greater than zero.');
    if (!reason || String(reason).trim().length < 2) throw new Error('Adjustment reason is required.');

    const snap = await getSnapshot(tenantId, branchId);
    if (!snap) throw new Error('No synced offline snapshot found for this branch.');

    const prod = (snap.globalPrices || []).find((p) => p.productId === productId);
    if (!prod) throw new Error('Product not found in local branch snapshot.');

    const inbound = ['OPENING_STOCK', 'STOCK_IN', 'ADJUSTMENT_POSITIVE', 'CUSTOMER_RETURN_RESTOCK'].includes(movementType);
    const data = await getPosProductsOffline(tenantId, branchId, warehouseId);
    const prodView = (data.products || []).find((p) => p.id === productId);
    const currentAvail = parseFloat(prodView?.availableQuantity || '0') || 0;
    if (!inbound && currentAvail < qtyNum) {
      throw new Error(`Insufficient local available stock (${currentAvail.toFixed(4)}) for negative deduction of ${qtyNum}.`);
    }

    if (batchId && !inbound) {
      const b = (data.batches || []).find((x) => x.batchId === batchId);
      const todayStr = new Date().toISOString().slice(0, 10);
      if (!b || b.status === 'EXPIRED' || b.status === 'QUARANTINED' || (b.expiryDate && b.expiryDate < todayStr)) {
        throw new Error('Selected batch is expired or quarantined and cannot be deducted.');
      }
      if ((parseFloat(b.availableQuantity || '0') || 0) < qtyNum) {
        throw new Error(`Selected batch has only ${b.availableQuantity} available.`);
      }
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const commandId = crypto.randomUUID ? crypto.randomUUID() : `${id}-cmd`;
    const deviceId = getOrCreateDeviceId();
    const existingOutbox = await listOutboxCommands(tenantId);
    const nextSeq = existingOutbox.reduce((max, x) => Math.max(max, x.localSeq || 0), 0) + 1;
    const commandType = ['ADJUSTMENT_POSITIVE', 'ADJUSTMENT_NEGATIVE'].includes(movementType)
      ? 'INV_RECORD_ADJUSTMENT'
      : 'INV_RECORD_MOVEMENT';

    const signedDelta = inbound ? qtyNum : -qtyNum;
    const movRecord = {
      id,
      tenantId,
      branchId,
      warehouseId,
      productId,
      productSku: prod.sku,
      productName: prod.name,
      batchId: batchId || null,
      serialId: serialId || null,
      movementType,
      uomCode: prod.baseUom || 'PCS',
      qtyDelta: signedDelta.toFixed(6),
      reason: String(reason).trim(),
      notes: notes || null,
      syncState: 'PENDING_SYNC',
      outboxCommandId: commandId,
      serverReferenceId: null,
      conflictReason: null,
      createdAt: now,
    };

    const outboxCmd = {
      localSeq: nextSeq,
      commandId,
      tenantId,
      branchId,
      deviceId,
      actorUserId: userId,
      commandType,
      schemaVersion: 1,
      occurredAt: now,
      status: 'PENDING',
      retryCount: 0,
      payload: {
        branchId,
        warehouseId,
        productId,
        batchId: batchId || null,
        serialId: serialId || null,
        movementType,
        quantity: qtyNum.toFixed(6),
        uomCode: prod.baseUom || 'PCS',
        reason: String(reason).trim(),
        notes: notes || null,
        occurredAt: now,
        entrySource: 'MANUAL',
      },
    };

    if (hasTauriIpc()) {
      await invokeTauriStrict('desktop_queue_offline_movement', {
        req: {
          id,
          commandId,
          tenantId,
          branchId,
          warehouseId,
          deviceId,
          actorUserId: userId,
          productId,
          productSku: prod.sku || null,
          productName: prod.name || null,
          batchId: batchId || null,
          serialId: serialId || null,
          entryKind: commandType === 'INV_RECORD_ADJUSTMENT' ? 'ADJUSTMENT' : 'MOVEMENT',
          movementType,
          uomCode: prod.baseUom || 'PCS',
          inputQty: qtyNum.toFixed(6),
          qtyDelta: signedDelta.toFixed(6),
          reason: String(reason).trim(),
          notes: notes || null,
          payloadJson: JSON.stringify(outboxCmd.payload),
        },
      });
    }

    snap.pendingStockDeltas = snap.pendingStockDeltas || {};
    snap.pendingStockDeltas[productId] = ((parseFloat(snap.pendingStockDeltas[productId] || '0') || 0) + signedDelta).toFixed(6);
    if (batchId) {
      snap.pendingBatchDeltas = snap.pendingBatchDeltas || {};
      snap.pendingBatchDeltas[batchId] = ((parseFloat(snap.pendingBatchDeltas[batchId] || '0') || 0) + signedDelta).toFixed(6);
    }

    await idbPut(STORES.MOVEMENTS, movRecord);
    await idbPut(STORES.OUTBOX, outboxCmd);
    await idbPut(STORES.SNAPSHOTS, snap);
    return movRecord;
  }

  async function createOfflineTransferRequest(params) {
    const {
      tenantId, branchId, sourceWarehouseId, destinationBranchId,
      destinationWarehouseId, userId, lines, notes,
    } = params;
    await assertAuthorizedOfflineScope(tenantId, branchId, 'inv:movement:post', true, 'stockTransfers');
    if (destinationBranchId === branchId) {
      throw new Error('Destination branch must differ from source branch.');
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new Error('At least one product line is required for transfer request.');
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const commandId = crypto.randomUUID ? crypto.randomUUID() : `${id}-cmd`;
    const deviceId = getOrCreateDeviceId();
    const existingOutbox = await listOutboxCommands(tenantId);
    const nextSeq = existingOutbox.reduce((max, x) => Math.max(max, x.localSeq || 0), 0) + 1;

    const record = {
      id,
      tenantId,
      branchId,
      sourceBranchId: branchId,
      sourceWarehouseId,
      destinationBranchId,
      destinationWarehouseId: destinationWarehouseId || null,
      notes: notes || null,
      lines,
      status: 'TRANSFER_REQUEST_PENDING',
      syncState: 'PENDING_SYNC',
      outboxCommandId: commandId,
      serverTransferId: null,
      serverTransferNumber: null,
      conflictReason: null,
      createdAt: now,
    };

    const outboxCmd = {
      localSeq: nextSeq,
      commandId,
      tenantId,
      branchId,
      deviceId,
      actorUserId: userId,
      commandType: 'INV_REQUEST_TRANSFER',
      schemaVersion: 1,
      occurredAt: now,
      status: 'PENDING',
      retryCount: 0,
      payload: {
        sourceBranchId: branchId,
        sourceWarehouseId,
        destinationBranchId,
        ...(destinationWarehouseId ? { destinationWarehouseId } : {}),
        autoComplete: false,
        notes: notes || null,
        lines: lines.map((l) => ({
          productId: l.productId,
          quantity: Number(l.quantity).toFixed(6),
          ...(l.uomCode ? { uomCode: l.uomCode } : {}),
          ...(l.batchId ? { sourceBatchId: l.batchId } : {}),
        })),
      },
    };

    // NOTE: Transfer request does NOT mutate stock balance offline; stock moves only on server transfer execution.
    if (hasTauriIpc()) {
      await invokeTauriStrict('desktop_queue_offline_transfer', {
        req: {
          id,
          commandId,
          tenantId,
          sourceBranchId: branchId,
          sourceWarehouseId,
          destinationBranchId,
          destinationWarehouseId: destinationWarehouseId || null,
          deviceId,
          actorUserId: userId,
          notes: notes || null,
          linesJson: JSON.stringify(outboxCmd.payload.lines),
          payloadJson: JSON.stringify(outboxCmd.payload),
        },
      });
    }
    await idbPut(STORES.TRANSFERS, record);
    await idbPut(STORES.OUTBOX, outboxCmd);
    return record;
  }

  async function recordOfflineWasteDraft(params) {
    const { tenantId, branchId, warehouseId, reasonCode, description, lines } = params || {};
    const dev = await assertAuthorizedOfflineScope(tenantId, branchId, 'inv:waste:create', true);
    const actorUserId = (dev && dev.actorUserId) || (params && params.actorUserId) || '';
    if (!warehouseId) throw new Error('Warehouse is required for waste draft.');
    const normalizedReason = String(reasonCode || '').trim().toUpperCase();
    if (!normalizedReason) throw new Error('Waste reason is required.');
    if (normalizedReason === 'OTHER' && (!description || !String(description).trim())) {
      throw new Error('Description is mandatory when reason is OTHER.');
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new Error('At least one product line is required for waste draft.');
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const commandId = crypto.randomUUID ? crypto.randomUUID() : `${id}-wst-cmd`;
    const deviceId = getOrCreateDeviceId();
    const existingOutbox = await listOutboxCommands(tenantId);
    const nextSeq = existingOutbox.reduce((max, x) => Math.max(max, x.localSeq || 0), 0) + 1;

    const cleanLines = lines.map((l) => ({
      productId: l.productId,
      productName: l.productName || null,
      productSku: l.productSku || null,
      quantity: Number(l.quantity).toFixed(6),
      ...(l.uomCode ? { uomCode: String(l.uomCode).trim().toUpperCase() } : {}),
      ...(l.batchId ? { batchId: l.batchId } : {}),
      ...(l.batchNumber ? { batchNumber: l.batchNumber } : {}),
      ...(l.serialId ? { serialId: l.serialId } : {}),
      ...(l.serialNumber ? { serialNumber: l.serialNumber } : {}),
      ...(l.stockIntakeLotId ? { stockIntakeLotId: l.stockIntakeLotId } : {}),
      ...(l.notes ? { notes: l.notes } : {}),
    }));

    const record = {
      id,
      tenantId,
      branchId,
      warehouseId,
      reasonCode: normalizedReason,
      reasonName: params.reasonName || normalizedReason,
      description: description ? String(description).trim() : null,
      lines: cleanLines,
      status: 'OFFLINE_DRAFT',
      syncState: 'PENDING_SYNC',
      outboxCommandId: commandId,
      serverWasteLogId: null,
      serverWasteNumber: null,
      conflictReason: null,
      actorUserId,
      createdAt: now,
      syncedAt: null,
    };

    const outboxCmd = {
      localSeq: nextSeq,
      commandId,
      tenantId,
      branchId,
      deviceId,
      actorUserId,
      commandType: 'INV_CREATE_WASTE_DRAFT',
      schemaVersion: 1,
      occurredAt: now,
      status: 'PENDING',
      retryCount: 0,
      payload: {
        branchId,
        warehouseId,
        reasonCode: normalizedReason,
        description: description ? String(description).trim() : null,
        confirmImmediately: false,
        syncCommandId: commandId,
        lines: cleanLines.map((l) => ({
          productId: l.productId,
          wasteQty: l.quantity,
          ...(l.uomCode ? { uomCode: l.uomCode } : {}),
          ...(l.batchId ? { batchId: l.batchId } : {}),
          ...(l.serialId ? { serialId: l.serialId } : {}),
          ...(l.stockIntakeLotId ? { stockIntakeLotId: l.stockIntakeLotId } : {}),
          ...(l.notes ? { notes: l.notes } : {}),
        })),
      },
    };

    // Offline waste draft does NOT confirm or post authoritative server stock deduction offline; it queues DRAFT for sync & confirmation.
    if (hasTauriIpc()) {
      await invokeTauriStrict('desktop_queue_offline_waste_draft', {
        req: {
          id,
          commandId,
          tenantId,
          branchId,
          warehouseId,
          deviceId,
          actorUserId,
          reasonCode: normalizedReason,
          description: description ? String(description).trim() : null,
          linesJson: JSON.stringify(outboxCmd.payload.lines),
          payloadJson: JSON.stringify(outboxCmd.payload),
        },
      });
    }
    await idbPut(STORES.WASTE_DRAFTS, record);
    await idbPut(STORES.OUTBOX, outboxCmd);
    return record;
  }

  async function listOfflineMovements(tenantId, branchId) {
    const items = await idbGetAllByTenantBranch(STORES.MOVEMENTS, tenantId, branchId);
    return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function listOfflineTransfers(tenantId, branchId) {
    const items = await idbGetAllByTenantBranch(STORES.TRANSFERS, tenantId, branchId);
    return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function listOfflineWasteDrafts(tenantId, branchId) {
    const items = await idbGetAllByTenantBranch(STORES.WASTE_DRAFTS, tenantId, branchId);
    return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function listLocalConflicts(tenantId, branchId) {
    const items = await idbGetAllByTenantBranch(STORES.CONFLICTS, tenantId, branchId);
    if (hasTauriIpc()) {
      const sqlConflicts = await invokeTauri('desktop_list_conflicts', { tenantId, branchId });
      if (Array.isArray(sqlConflicts) && sqlConflicts.length > 0) {
        const byCmd = new Map(items.map((x) => [x.commandId, x]));
        for (const sc of sqlConflicts) {
          if (!byCmd.has(sc.commandId)) {
            let parsedDetails = {};
            let parsedPayload = {};
            try { parsedDetails = JSON.parse(sc.detailsJson || '{}'); } catch { parsedDetails = {}; }
            try { parsedPayload = JSON.parse(sc.originalPayloadJson || '{}'); } catch { parsedPayload = {}; }
            items.push({
              id: sc.id,
              tenantId,
              branchId,
              commandId: sc.commandId,
              commandType: sc.commandType,
              conflictCode: sc.conflictCode,
              status: sc.status,
              details: parsedDetails,
              originalPayload: parsedPayload,
              createdAt: sc.createdAt,
              resolvedAt: sc.resolvedAt || null,
            });
          }
        }
      }
    }
    return items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  async function recoverInFlightCommands(tenantId) {
    const outbox = await listOutboxCommands(tenantId);
    let recovered = 0;
    for (const cmd of outbox) {
      if (cmd.status === 'IN_FLIGHT') {
        cmd.status = 'PENDING';
        cmd.retryCount = (cmd.retryCount || 0) + 1;
        cmd.lastError = cmd.lastError || 'Recovered from interrupted sync';
        await idbPut(STORES.OUTBOX, cmd);
        recovered++;
      }
    }
    if (hasTauriIpc()) {
      await invokeTauri('desktop_recover_in_flight_outbox', { tenantId });
    }
    return recovered;
  }

  async function getSyncMetaState(tenantId) {
    return idbGet(STORES.RECOVERY, `sync_meta::${tenantId}`);
  }

  async function saveSyncMetaState(tenantId, patch) {
    const key = `sync_meta::${tenantId}`;
    const prev = (await idbGet(STORES.RECOVERY, key)) || { key, tenantId };
    const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
    await idbPut(STORES.RECOVERY, next);
    return next;
  }

  async function getSyncStatusSummary(tenantId, branchId, isOnline) {
    const outbox = await listOutboxCommands(tenantId);
    const conflicts = await listLocalConflicts(tenantId, branchId);
    const openConflicts = conflicts.filter((c) => c.status === 'OPEN' || c.status === 'QUARANTINED');
    const pendingCount = outbox.filter((o) => o.status === 'PENDING' || o.status === 'IN_FLIGHT').length;
    const failedCount = outbox.filter((o) => o.status === 'PENDING' && o.retryCount > 0 && Boolean(o.lastError)).length;
    const meta = await idbGet(STORES.RECOVERY, `sync_meta::${tenantId}`);
    const dev = await getDeviceContext();

    let connectionState = 'ONLINE';
    if (_syncInFlight) connectionState = 'SYNCING';
    else if (!isOnline) connectionState = 'OFFLINE';
    else if (openConflicts.length > 0) connectionState = 'CONFLICT';
    else if (failedCount > 0 || (meta?.lastError && pendingCount > 0)) connectionState = 'SYNC_FAILED';
    else if (pendingCount > 0) connectionState = 'PENDING_SYNC';

    return {
      connectionState,
      isOnline: Boolean(isOnline),
      isSyncing: _syncInFlight,
      pendingCount,
      failedCount,
      openConflictCount: openConflicts.length,
      lastSyncAttemptAt: meta?.lastSyncAttemptAt || null,
      lastSyncSuccessAt: meta?.lastSyncSuccessAt || null,
      lastError: meta?.lastError || null,
      deviceSecurityStatus: dev?.securityStatus || 'ACTIVE',
      revokedReason: dev?.revokedReason || null,
    };
  }

  async function syncNow(params) {
    const { tenantId, branchId, warehouseId, apiFetchFn } = params;
    if (!tenantId || !branchId || typeof apiFetchFn !== 'function') {
      throw new Error('Missing tenantId, branchId, or apiFetchFn for sync.');
    }
    if (_syncInFlight) {
      return { skipped: true, reason: 'Sync already in progress' };
    }

    _syncInFlight = true;
    const nowIso = new Date().toISOString();
    const deviceId = getOrCreateDeviceId();
    let appliedCount = 0;
    let duplicateCount = 0;
    let quarantinedCount = 0;
    let conflictFlaggedCount = 0;
    let lastError = null;

    try {
      const devCtxBeforeSync = await getDeviceContext();
      const metaBeforeSync = await getSyncMetaState(tenantId);
      const subBeforeSync = metaBeforeSync?.subscriptionState || devCtxBeforeSync?.subscriptionSnapshot || null;
      await enrollDeviceIfEntitled({
        tenantId,
        branchId,
        apiFetchFn,
        subscriptionState: subBeforeSync,
        silent: true,
      }).catch((enrollErr) => {
        if (enrollErr?.errorCode === 'SYNC_DEVICE_REVOKED' || String(enrollErr?.message || '').includes('SYNC_DEVICE_REVOKED')) {
          throw enrollErr;
        }
      });

      await recoverInFlightCommands(tenantId);
      const allOutbox = (await listOutboxCommands(tenantId))
        .filter((c) => c.status === 'PENDING' && (!c.branchId || c.branchId === branchId))
        .sort((a, b) => (a.localSeq || 0) - (b.localSeq || 0));

      if (allOutbox.length > 0) {
        const batch = allOutbox.slice(0, 50);
        for (const c of batch) {
          c.status = 'IN_FLIGHT';
          await idbPut(STORES.OUTBOX, c);
        }

        try {
          let seqCursor = 0;
          const commands = batch.map((c) => {
            const rawSeq = Number(c.localSeq || 0);
            seqCursor = rawSeq > seqCursor ? rawSeq : seqCursor + 1;
            return {
              localSeq: seqCursor,
              commandId: c.commandId,
              tenantId: c.tenantId,
              branchId: c.branchId || branchId,
              deviceId: c.deviceId || deviceId,
              actorUserId: c.actorUserId,
              commandType: c.commandType,
              schemaVersion: c.schemaVersion || 1,
              occurredAt: c.occurredAt,
              payload: c.payload || {},
            };
          });

          const pushRes = await apiFetchFn('/v1/sync/push', {
            method: 'POST',
            body: JSON.stringify({ deviceId, branchId, commands }),
            silent: true,
          });

          const invoices = await listLocalInvoices(tenantId, branchId);
          const movements = await listOfflineMovements(tenantId, branchId);
          const transfers = await listOfflineTransfers(tenantId, branchId);
          const wasteDrafts = await listOfflineWasteDrafts(tenantId, branchId);
          const invByCmd = new Map(invoices.map((i) => [i.outboxCommandId, i]));
          const movByCmd = new Map(movements.map((m) => [m.outboxCommandId, m]));
          const trfByCmd = new Map(transfers.map((t) => [t.outboxCommandId, t]));
          const wstByCmd = new Map(wasteDrafts.map((w) => [w.outboxCommandId, w]));
          const batchByCmd = new Map(batch.map((b) => [b.commandId, b]));

          for (const rec of (pushRes.receipts || [])) {
            const cmdObj = batchByCmd.get(rec.commandId);
            const isQuarantined = rec.status === 'QUARANTINED';
            const isFlag = rec.status === 'APPLIED_WITH_CONFLICT_FLAG';

            if (rec.status === 'APPLIED') appliedCount++;
            else if (rec.status === 'DUPLICATE_IGNORED') duplicateCount++;
            else if (isQuarantined) quarantinedCount++;
            else if (isFlag) conflictFlaggedCount++;

            if (cmdObj) {
              cmdObj.status = isQuarantined ? 'QUARANTINED' : 'SYNCED';
              cmdObj.lastError = rec.errorMessage || rec.conflictCode || null;
              await idbPut(STORES.OUTBOX, cmdObj);
            }

            const nextState = isQuarantined
              ? 'QUARANTINED'
              : (isFlag ? 'CONFLICT_FLAGGED' : 'SERVER_CONFIRMED');

            const inv = invByCmd.get(rec.commandId);
            if (inv) {
              inv.syncState = nextState;
              inv.serverConfirmed = !isQuarantined;
              inv.serverInvoiceId = rec.serverReferenceId || inv.serverInvoiceId || null;
              inv.serverInvoiceNumber = rec.serverReferenceNumber || inv.serverInvoiceNumber || null;
              inv.conflictReason = rec.errorMessage || rec.conflictCode || null;
              await idbPut(STORES.INVOICES, inv);
            }

            const mov = movByCmd.get(rec.commandId);
            if (mov) {
              mov.syncState = nextState;
              mov.serverReferenceId = rec.serverReferenceId || mov.serverReferenceId || null;
              mov.conflictReason = rec.errorMessage || rec.conflictCode || null;
              await idbPut(STORES.MOVEMENTS, mov);
            }

            const trf = trfByCmd.get(rec.commandId);
            if (trf) {
              trf.syncState = nextState;
              trf.status = isQuarantined ? 'QUARANTINED' : (isFlag ? 'CONFLICT_FLAGGED' : 'SERVER_CONFIRMED');
              trf.serverTransferId = rec.serverReferenceId || trf.serverTransferId || null;
              trf.serverTransferNumber = rec.serverReferenceNumber || trf.serverTransferNumber || null;
              trf.conflictReason = rec.errorMessage || rec.conflictCode || null;
              await idbPut(STORES.TRANSFERS, trf);
            }

            const wst = wstByCmd.get(rec.commandId);
            if (wst) {
              wst.syncState = nextState;
              wst.status = isQuarantined ? 'QUARANTINED' : (isFlag ? 'CONFLICT_FLAGGED' : 'SERVER_DRAFT_SYNCED');
              wst.serverWasteLogId = rec.serverReferenceId || wst.serverWasteLogId || null;
              wst.serverWasteNumber = rec.serverReferenceNumber || wst.serverWasteNumber || null;
              wst.conflictReason = rec.errorMessage || rec.conflictCode || null;
              wst.syncedAt = isQuarantined ? null : nowIso;
              await idbPut(STORES.WASTE_DRAFTS, wst);
            }

            if (isQuarantined || isFlag) {
              const conflictId = rec.conflictId || rec.commandId;
              await idbPut(STORES.CONFLICTS, {
                id: conflictId,
                tenantId,
                branchId,
                deviceId,
                commandId: rec.commandId,
                commandType: cmdObj?.commandType || 'POS_RECORD_SALE',
                conflictCode: rec.conflictCode || 'SYNC_CONFLICT',
                status: isQuarantined ? 'QUARANTINED' : 'OPEN',
                localReferenceNumber: inv?.invoiceNumber || mov?.productSku || null,
                details: { message: rec.errorMessage || rec.conflictCode, ...(rec.serverDetails || {}) },
                originalPayload: cmdObj?.payload || {},
                createdAt: nowIso,
                resolvedAt: null,
              });
            }
          }

          if (hasTauriIpc() && Array.isArray(pushRes.receipts) && pushRes.receipts.length > 0) {
            await invokeTauri('desktop_apply_sync_receipts', {
              req: {
                tenantId,
                branchId,
                deviceId,
                receipts: pushRes.receipts,
              },
            }).catch(() => undefined);
          }
        } catch (pushErr) {
          lastError = pushErr?.message || String(pushErr);
          for (const c of batch) {
            c.status = 'PENDING';
            c.retryCount = (c.retryCount || 0) + 1;
            c.lastError = lastError;
            await idbPut(STORES.OUTBOX, c);
          }
          if (pushErr?.errorCode === 'SYNC_DEVICE_REVOKED' || lastError.includes('SYNC_DEVICE_REVOKED')) {
            const dev = await getDeviceContext();
            if (dev) {
              dev.securityStatus = 'REVOKED';
              dev.revokedReason = lastError;
              await idbPut(STORES.DEVICE, dev);
            }
            if (hasTauriIpc()) {
              await invokeTauri('desktop_set_device_security_state', {
                tenantId,
                deviceId,
                status: 'REVOKED',
                revokedReason: lastError,
              });
            }
          }
          await saveSyncMetaState(tenantId, { lastSyncAttemptAt: nowIso, lastError });
          throw pushErr;
        }
      } else if (hasTauriIpc()) {
        const bearerToken =
          params.bearerToken ||
          (typeof localStorage !== 'undefined' ? localStorage.getItem('nexstock_session_token') : null);
        const apiBaseUrl =
          params.apiBaseUrl ||
          (typeof window !== 'undefined' && typeof window.resolveApiBaseUrl === 'function'
            ? window.resolveApiBaseUrl()
            : null);
        if (bearerToken && apiBaseUrl) {
          const sqliteStatus = await invokeTauri('desktop_get_status', {}).catch(() => null);
          if (sqliteStatus && sqliteStatus.pendingOutboxCount > 0) {
            const flushed = await invokeTauri('desktop_flush_sync_outbox', {
              req: {
                apiBaseUrl,
                bearerToken,
                tenantId,
                branchId,
                deviceId,
              },
            });
            if (flushed) {
              appliedCount += Number(flushed.applied || 0);
              duplicateCount += Number(flushed.duplicates || 0);
              conflictFlaggedCount += Number(flushed.conflictFlagged || 0);
              quarantinedCount += Number(flushed.quarantined || 0);
            }
          }
        }
      }

      const fresh = await getDataFreshness(tenantId, branchId);
      const pullRes = await apiFetchFn(
        `/v1/sync/pull?branchId=${encodeURIComponent(branchId)}&deviceId=${encodeURIComponent(deviceId)}${fresh.syncedAt ? `&since=${encodeURIComponent(fresh.syncedAt)}` : ''}`,
        { silent: true },
      );

      if (pullRes && pullRes.deviceAuthorized === false) {
        const dev = await getDeviceContext();
        const revokedMsg = pullRes.revokedReason || 'Device authorization revoked by administrator.';
        if (dev) {
          dev.securityStatus = 'REVOKED';
          dev.revokedReason = revokedMsg;
          await idbPut(STORES.DEVICE, dev);
        }
        if (hasTauriIpc()) {
          await invokeTauri('desktop_set_device_security_state', {
            tenantId,
            deviceId,
            status: 'REVOKED',
            revokedReason: revokedMsg,
          });
        }
      }

      if (pullRes && pullRes.snapshot) {
        const remainingPending = (await listOutboxCommands(tenantId)).filter(
          (x) => x.status === 'PENDING' || x.status === 'IN_FLIGHT',
        ).length;
        await ingestServerSnapshot({
          tenantId,
          branchId,
          warehouseId: warehouseId || '',
          snapshot: {
            ...pullRes.snapshot,
            subscriptionState: pullRes.subscriptionState || pullRes.snapshot.subscriptionState || null,
          },
          clearPendingDeltas: remainingPending === 0,
        });
      }

      for (const sc of (pullRes?.openConflicts || [])) {
        await idbPut(STORES.CONFLICTS, {
          id: sc.id,
          tenantId: sc.tenantId,
          branchId: sc.branchId,
          deviceId: sc.deviceId,
          commandId: sc.commandId,
          commandType: sc.commandType || 'POS_RECORD_SALE',
          conflictCode: sc.conflictType,
          status: sc.status,
          details: sc.details || {},
          originalPayload: sc.originalPayload || {},
          createdAt: sc.createdAt,
          resolvedAt: sc.resolvedAt || null,
        });
      }

      await saveSyncMetaState(tenantId, {
        lastSyncAttemptAt: nowIso,
        lastSyncSuccessAt: nowIso,
        lastError: null,
        ...(pullRes?.subscriptionState ? { subscriptionState: pullRes.subscriptionState } : {}),
      });

      return {
        skipped: false,
        appliedCount,
        duplicateCount,
        quarantinedCount,
        conflictFlaggedCount,
        openConflicts: pullRes?.openConflictsCount || 0,
      };
    } catch (err) {
      if (!lastError) {
        lastError = err?.message || String(err);
        await saveSyncMetaState(tenantId, { lastSyncAttemptAt: nowIso, lastError });
      }
      throw err;
    } finally {
      _syncInFlight = false;
    }
  }

  async function resolveLocalConflict(params) {
    const { tenantId, branchId, conflictId, action, notes, apiFetchFn } = params;
    const res = await apiFetchFn(`/v1/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action, ...(notes ? { notes } : {}) }),
    });
    const conflicts = await listLocalConflicts(tenantId, branchId);
    const target = conflicts.find((c) => c.id === conflictId);
    if (target) {
      target.status = res.conflict?.status || (action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED');
      target.resolutionAction = action;
      target.resolutionNotes = notes || null;
      target.resolvedAt = res.conflict?.resolvedAt || new Date().toISOString();
      await idbPut(STORES.CONFLICTS, target);

      const invoices = await listLocalInvoices(tenantId, branchId);
      const inv = invoices.find((i) => i.outboxCommandId === target.commandId);
      if (inv) {
        inv.syncState = action === 'MARK_VOIDED_REFUND_REQUIRED' ? 'CONFLICT_FLAGGED' : 'SERVER_CONFIRMED';
        inv.serverConfirmed = action !== 'MARK_VOIDED_REFUND_REQUIRED';
        inv.serverInvoiceId = res.replayedReferenceId || inv.serverInvoiceId || null;
        inv.serverInvoiceNumber = res.replayedReferenceNumber || inv.serverInvoiceNumber || null;
        inv.conflictReason = action === 'MARK_VOIDED_REFUND_REQUIRED' ? 'Marked Voided / Customer Refund' : null;
        await idbPut(STORES.INVOICES, inv);
      }
      const movs = await listOfflineMovements(tenantId, branchId);
      const mov = movs.find((m) => m.outboxCommandId === target.commandId);
      if (mov) {
        mov.syncState = 'SERVER_CONFIRMED';
        mov.serverReferenceId = res.replayedReferenceId || mov.serverReferenceId || null;
        mov.conflictReason = null;
        await idbPut(STORES.MOVEMENTS, mov);
      }
      const trfs = await listOfflineTransfers(tenantId, branchId);
      const trf = trfs.find((t) => t.outboxCommandId === target.commandId);
      if (trf) {
        trf.syncState = 'SERVER_CONFIRMED';
        trf.status = 'SERVER_CONFIRMED';
        trf.serverTransferId = res.replayedReferenceId || trf.serverTransferId || null;
        trf.serverTransferNumber = res.replayedReferenceNumber || trf.serverTransferNumber || null;
        trf.conflictReason = null;
        await idbPut(STORES.TRANSFERS, trf);
      }
      const wds = await listOfflineWasteDrafts(tenantId, branchId);
      const wd = wds.find((w) => w.outboxCommandId === target.commandId);
      if (wd) {
        wd.syncState = 'SERVER_CONFIRMED';
        wd.serverWasteLogId = res.replayedReferenceId || wd.serverWasteLogId || null;
        wd.serverWasteNumber = res.replayedReferenceNumber || wd.serverWasteNumber || null;
        wd.conflictReason = null;
        await idbPut(STORES.WASTE_DRAFTS, wd);
      }
    }
    if (hasTauriIpc()) {
      await invokeTauri('desktop_resolve_local_conflict', {
        req: {
          tenantId,
          conflictId,
          status: res.conflict?.status || (action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED'),
          resolutionAction: action,
          resolutionNotes: notes || null,
          resolvedByUserId: null,
          replayedReferenceId: res.replayedReferenceId || null,
          replayedReferenceNumber: res.replayedReferenceNumber || null,
        },
      });
    }
    return res;
  }

  async function exportRecoveryBackup(tenantId, branchId) {
    const raw = {
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      tenantId,
      branchId,
      deviceId: getOrCreateDeviceId(),
      pendingOutbox: await listOutboxCommands(tenantId),
      localInvoices: await listLocalInvoices(tenantId, branchId),
      inventoryMovements: await listOfflineMovements(tenantId, branchId),
      transferRequests: await listOfflineTransfers(tenantId, branchId),
      wasteDrafts: await listOfflineWasteDrafts(tenantId, branchId),
      conflicts: await listLocalConflicts(tenantId, branchId),
    };
    const checksumSha256 = await computeSha256Hex(JSON.stringify(raw));
    return { ...raw, checksumSha256 };
  }

  async function importRecoveryBackup(backup) {
    const { checksumSha256, ...withoutChecksum } = backup || {};
    const expected = await computeSha256Hex(JSON.stringify(withoutChecksum));
    if (expected !== checksumSha256) {
      throw new Error('Recovery backup checksum failed. File may be corrupted.');
    }
    let restored = 0;
    let skipped = 0;
    const existing = new Set((await listOutboxCommands(backup.tenantId)).map((x) => x.commandId));
    for (const cmd of (backup.pendingOutbox || [])) {
      if (existing.has(cmd.commandId)) {
        skipped++;
        continue;
      }
      await idbPut(STORES.OUTBOX, cmd);
      restored++;
    }
    for (const inv of (backup.localInvoices || [])) {
      await idbPut(STORES.INVOICES, inv);
    }
    for (const mov of (backup.inventoryMovements || [])) {
      await idbPut(STORES.MOVEMENTS, mov);
    }
    for (const trf of (backup.transferRequests || [])) {
      await idbPut(STORES.TRANSFERS, trf);
    }
    for (const wd of (backup.wasteDrafts || [])) {
      await idbPut(STORES.WASTE_DRAFTS, wd);
    }
    return { restoredOutboxCount: restored, skippedDuplicatesCount: skipped };
  }

  async function getDesktopRuntimeStatus() {
    if (!hasTauriIpc()) return null;
    return invokeTauri('desktop_get_status', {});
  }

  async function checkDesktopIntegrity() {
    if (!hasTauriIpc()) return { ok: true, skipped: true };
    return invokeTauri('desktop_check_integrity', {});
  }

  async function queueDesktopPrintJob(req) {
    if (!hasTauriIpc()) return null;
    return invokeTauri('desktop_queue_print_job', { req });
  }

  async function enrollDeviceIfEntitled(params) {
    const { tenantId, branchId, apiFetchFn, appVersion, deviceName, subscriptionState } = params || {};
    if (!tenantId || !branchId || typeof apiFetchFn !== 'function') return null;

    const dev = await getDeviceContext();
    const meta = await getSyncMetaState(tenantId);
    const snap = subscriptionState || meta?.subscriptionState || dev?.subscriptionSnapshot || null;
    if (dev && dev.securityStatus === 'REVOKED') {
      throw new Error(dev.revokedReason || 'SYNC_DEVICE_REVOKED: Device revoked.');
    }
    const clientPlatform = detectClientPlatform();
    const featureKey = clientPlatform === 'TAURI_DESKTOP' ? 'desktopOfflinePos' : 'mobileOfflinePos';
    if (snap) {
      if (snap.isReadOnly || snap.status === 'READ_ONLY' || snap.status === 'EXPIRED' || snap.status === 'PAST_DUE' || snap.status === 'SUSPENDED' || snap.status === 'CANCELLED') {
        return { enrolled: false, skipped: true, reason: 'SUBSCRIPTION_READ_ONLY' };
      }
      if (snap.features && snap.features[featureKey] === false) {
        return { enrolled: false, skipped: true, reason: 'FEATURE_NOT_ENTITLED' };
      }
    }

    const deviceId = getOrCreateDeviceId();
    const enrollCacheKey = `nexstock_enrolled_dev_${tenantId}_${branchId}_${deviceId}`;
    try {
      const cachedAt = Number(localStorage.getItem(enrollCacheKey) || '0');
      if (cachedAt > 0 && Date.now() - cachedAt < 15 * 60 * 1000) {
        return { enrolled: true, cached: true, deviceId };
      }
    } catch { /* ignore storage read failures */ }

    const resolvedName = deviceName || (clientPlatform === 'TAURI_DESKTOP'
      ? `NexStock Windows Desktop (${typeof navigator !== 'undefined' ? (navigator.platform || 'Win32') : 'Win32'})`
      : 'NexStock Web/PWA Terminal');

    try {
      const res = await apiFetchFn('/v1/sync/devices/enroll', {
        method: 'POST',
        silent: true,
        body: JSON.stringify({
          deviceId,
          branchId,
          clientPlatform,
          deviceName: resolvedName.slice(0, 120),
          appVersion: appVersion || '0.1.0',
        }),
      });
      try {
        localStorage.setItem(enrollCacheKey, String(Date.now()));
      } catch { /* ignore storage write failures */ }
      if (hasTauriIpc()) {
        await invokeTauri('desktop_set_device_security_state', {
          tenantId,
          deviceId,
          status: 'ACTIVE',
          revokedReason: null,
        });
      }
      return { enrolled: true, cached: false, device: res };
    } catch (err) {
      const msg = String(err?.message || '');
      if (err?.errorCode === 'SYNC_DEVICE_REVOKED' || msg.includes('SYNC_DEVICE_REVOKED')) {
        if (dev) {
          dev.securityStatus = 'REVOKED';
          dev.revokedReason = msg;
          await idbPut(STORES.DEVICE, dev);
        }
        if (hasTauriIpc()) {
          await invokeTauri('desktop_set_device_security_state', {
            tenantId,
            deviceId,
            status: 'REVOKED',
            revokedReason: msg,
          });
        }
        throw err;
      }
      if (err?.errorCode === 'SUB_FEATURE_NOT_ENTITLED' || err?.errorCode === 'SUB_READ_ONLY_MODE' || err?.status === 403) {
        return { enrolled: false, skipped: true, reason: err?.errorCode || 'FORBIDDEN' };
      }
      throw err;
    }
  }

  async function flushDesktopSyncOutbox(req) {
    if (!hasTauriIpc()) return null;
    return invokeTauri('desktop_flush_sync_outbox', { req });
  }

  async function storeAuthSession(refreshToken, user) {
    if (!refreshToken || !hasTauriIpc()) return false;
    await invokeTauriStrict('desktop_store_auth_session', {
      req: {
        refreshToken: String(refreshToken),
        userId: user?.id ? String(user.id) : null,
        email: user?.email ? String(user.email) : null,
      },
    });
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('nexstock_refresh_token');
      }
    } catch { /* ignore */ }
    return true;
  }

  async function hasAuthRefreshSession() {
    if (hasTauriIpc()) {
      const res = await invokeTauri('desktop_has_auth_session', {});
      if (res && res.hasRefreshSession) return true;
      try {
        return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('nexstock_refresh_token'));
      } catch {
        return false;
      }
    }
    try {
      return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('nexstock_refresh_token'));
    } catch {
      return false;
    }
  }

  async function refreshDesktopAccessToken(apiBaseUrl) {
    if (!hasTauriIpc()) return null;
    let legacyRefresh = null;
    try {
      if (typeof localStorage !== 'undefined') {
        legacyRefresh = localStorage.getItem('nexstock_refresh_token') || null;
      }
    } catch { /* ignore */ }
    let res = null;
    try {
      res = await invokeTauriStrict('desktop_refresh_auth_session', {
        req: {
          apiBaseUrl: String(apiBaseUrl || ''),
          legacyRefreshToken: legacyRefresh,
        },
      });
    } catch (err) {
      return {
        ok: false,
        expired: false,
        temporaryError: true,
        error: err && err.message ? err.message : 'Desktop IPC refresh failed temporarily',
      };
    }
    if (!res || typeof res !== 'object') {
      return {
        ok: false,
        expired: false,
        temporaryError: true,
        error: 'Empty response from desktop session refresh',
      };
    }
    if ((res.ok || res.expired) && legacyRefresh) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('nexstock_refresh_token');
        }
      } catch { /* ignore */ }
    }
    return res;
  }

  async function clearAuthSession() {
    if (hasTauriIpc()) {
      try {
        await invokeTauri('desktop_clear_auth_session', {});
      } catch { /* ignore cleanup error on logout */ }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('nexstock_session_token');
        localStorage.removeItem('nexstock_auth_token');
        localStorage.removeItem('nexstock_refresh_token');
      }
    } catch { /* ignore */ }
  }

  async function exportEncryptedRecoveryBackup(tenantId, branchId, passphrase) {
    const plainBundle = await exportRecoveryBackup(tenantId, branchId);
    if (!hasTauriIpc()) {
      throw new Error('Encrypted desktop backup requires NexStock Desktop native runtime.');
    }
    return invokeTauriStrict('desktop_export_encrypted_backup', {
      req: {
        tenantId,
        branchId,
        deviceId: plainBundle.deviceId,
        passphrase: String(passphrase || ''),
        clientBundleJson: plainBundle,
      },
    });
  }

  async function importEncryptedRecoveryBackup({ expectedTenantId, passphrase, encryptedEnvelopeJson }) {
    if (!hasTauriIpc()) {
      throw new Error('Encrypted desktop restore requires NexStock Desktop native runtime.');
    }
    const res = await invokeTauriStrict('desktop_import_encrypted_backup', {
      req: {
        expectedTenantId: expectedTenantId || null,
        passphrase: String(passphrase || ''),
        encryptedEnvelopeJson: String(encryptedEnvelopeJson || ''),
      },
    });
    const decrypted = res?.decryptedBundle || null;
    if (decrypted) {
      const existing = new Set((await listOutboxCommands(decrypted.tenantId)).map((x) => x.commandId));
      for (const cmd of (decrypted.pendingOutbox || [])) {
        if (!existing.has(cmd.commandId)) {
          await idbPut(STORES.OUTBOX, cmd);
        }
      }
      for (const inv of (decrypted.localInvoices || [])) {
        await idbPut(STORES.INVOICES, inv);
      }
      for (const mov of (decrypted.inventoryMovements || [])) {
        await idbPut(STORES.MOVEMENTS, mov);
      }
      for (const trf of (decrypted.transferRequests || [])) {
        await idbPut(STORES.TRANSFERS, trf);
      }
      for (const wd of (decrypted.wasteDrafts || [])) {
        await idbPut(STORES.WASTE_DRAFTS, wd);
      }
    }
    return res;
  }

  async function openExternalUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) return false;
    if (hasTauriIpc()) {
      await invokeTauriStrict('desktop_open_external_url', { url: clean });
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(clean, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false;
  }

  async function discoverDesktopScanners() {
    if (!hasTauriIpc()) return null;
    return invokeTauriStrict('desktop_discover_scanner_devices', {});
  }

  async function probeDesktopSerialScanner(params) {
    if (!hasTauriIpc()) return null;
    return invokeTauriStrict('desktop_probe_serial_scanner', { req: params });
  }

  global.NexStockOfflineClient = {
    detectClientPlatform,
    hasTauriIpc,
    getOrCreateDeviceId,
    bindDeviceSession,
    getDeviceContext,
    ingestServerSnapshot,
    applyAuthoritativeStockUpdate,
    getDataFreshness,
    getPosProductsOffline,
    resolveBarcodeOffline,
    saveDraftCart,
    loadDraftCart,
    clearDraftCart,
    saveCachedShift,
    loadCachedShift,
    listLocalInvoices,
    listOutboxCommands,
    recordOfflineCashSale,
    getSerialsOffline,
    getExpiryAlertsOffline,
    recordOfflineStockAdjustment,
    createOfflineTransferRequest,
    recordOfflineWasteDraft,
    listOfflineMovements,
    listOfflineTransfers,
    listOfflineWasteDrafts,
    listLocalConflicts,
    recoverInFlightCommands,
    getSyncStatusSummary,
    syncNow,
    resolveLocalConflict,
    exportRecoveryBackup,
    importRecoveryBackup,
    exportEncryptedRecoveryBackup,
    importEncryptedRecoveryBackup,
    storeAuthSession,
    hasAuthRefreshSession,
    refreshDesktopAccessToken,
    clearAuthSession,
    getDesktopRuntimeStatus,
    checkDesktopIntegrity,
    openExternalUrl,
    queueDesktopPrintJob,
    discoverDesktopScanners,
    probeDesktopSerialScanner,
    flushDesktopSyncOutbox,
    enrollDeviceIfEntitled,
  };
})(typeof window !== 'undefined' ? window : globalThis);
