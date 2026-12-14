import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WEB_PUBLIC = resolve(__dirname, '../public');

interface FakeEvent {
  type: string;
  key?: string;
  target: FakeNode | null;
  currentTarget: FakeElement | null;
  bubbles: boolean;
  defaultPrevented: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
  _stopped: boolean;
}

class FakeClassList {
  private readonly owner: FakeElement;
  constructor(owner: FakeElement) {
    this.owner = owner;
  }
  private tokens(): string[] {
    const raw = this.owner.getAttribute('class') || '';
    return raw.trim() ? raw.trim().split(/\s+/) : [];
  }
  add(...names: string[]): void {
    const set = new Set(this.tokens());
    for (const n of names) set.add(n);
    this.owner.setAttribute('class', Array.from(set).join(' '));
  }
  remove(...names: string[]): void {
    const rm = new Set(names);
    this.owner.setAttribute(
      'class',
      this.tokens()
        .filter((t) => !rm.has(t))
        .join(' '),
    );
  }
  contains(name: string): boolean {
    return this.tokens().includes(name);
  }
}

class FakeNode {
  parentElement: FakeElement | null = null;
}

class FakeTextNode extends FakeNode {
  textContent: string;
  constructor(text: string) {
    super();
    this.textContent = text;
  }
}

class FakeElement extends FakeNode {
  readonly tagName: string;
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly childNodes: FakeNode[] = [];
  readonly listeners = new Map<string, Array<(e: FakeEvent) => void>>();
  readonly dataset: Record<string, string>;
  readonly classList: FakeClassList;
  private _innerHtml = '';

  constructor(tagName: string) {
    super();
    this.tagName = tagName.toUpperCase();
    this.classList = new FakeClassList(this);
    const attrs = this.attributes;
    this.dataset = new Proxy<Record<string, string>>(
      {},
      {
        get(_t, prop: string) {
          const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          return attrs.get(`data-${kebab}`);
        },
        set(_t, prop: string, value: string) {
          const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          attrs.set(`data-${kebab}`, String(value));
          return true;
        },
      },
    );
  }

  get id(): string {
    return this.attributes.get('id') || '';
  }

  set id(val: string) {
    this.attributes.set('id', val);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name.toLowerCase(), String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name.toLowerCase()) ?? null;
  }

  appendChild(node: FakeNode): FakeNode {
    node.parentElement = this;
    this.childNodes.push(node);
    if (node instanceof FakeElement) {
      this.children.push(node);
    }
    return node;
  }

  contains(other: FakeNode | null): boolean {
    let cur: FakeNode | null = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  matches(selector: string): boolean {
    const parts = selector.trim();
    if (parts === '.pos-product-card[data-product-id]') {
      return this.classList.contains('pos-product-card') && this.getAttribute('data-product-id') !== null;
    }
    if (parts === 'button[data-serial-idx]') {
      return this.tagName === 'BUTTON' && this.getAttribute('data-serial-idx') !== null;
    }
    if (parts.startsWith('.')) {
      return this.classList.contains(parts.slice(1));
    }
    if (parts.startsWith('#')) {
      return this.id === parts.slice(1);
    }
    return this.tagName === parts.toUpperCase();
  }

  closest(selector: string): FakeElement | null {
    if (this.matches(selector)) return this;
    let cur: FakeElement | null = this.parentElement;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (el: FakeElement) => {
      for (const child of el.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  addEventListener(type: string, listener: (e: FakeEvent) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  dispatchEvent(event: FakeEvent): boolean {
    let cur: FakeElement | null =
      event.target instanceof FakeElement ? event.target : event.target?.parentElement ?? null;
    while (cur) {
      event.currentTarget = cur;
      const list = cur.listeners.get(event.type) ?? [];
      for (const fn of list) {
        fn(event);
      }
      if (!event.bubbles || event._stopped) break;
      cur = cur.parentElement;
    }
    return !event.defaultPrevented;
  }

  get innerHTML(): string {
    return this._innerHtml;
  }

  set innerHTML(markup: string) {
    this._innerHtml = String(markup ?? '');
    this.children.length = 0;
    this.childNodes.length = 0;
    parseHtmlInto(this, this._innerHtml);
  }
}

function parseAttributes(attrStr: string, target: FakeElement): void {
  const attrRegex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrStr)) !== null) {
    const name = match[1];
    if (!name) continue;
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    target.setAttribute(name, value);
  }
}

function parseHtmlInto(root: FakeElement, html: string): void {
  const stack: FakeElement[] = [root];
  const voidTags = new Set(['IMG', 'INPUT', 'BR', 'HR', 'META', 'LINK']);
  const tokenRegex = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    const closingTag = match[1];
    const openingTag = match[2];
    const attrStr = match[3] || '';
    const selfClosing = match[4] === '/';
    const textChunk = match[5];
    const parent = stack[stack.length - 1] ?? root;

    if (closingTag) {
      const targetUpper = closingTag.toUpperCase();
      while (stack.length > 1) {
        const popped = stack.pop();
        if (popped && popped.tagName === targetUpper) break;
      }
    } else if (openingTag) {
      const el = new FakeElement(openingTag);
      parseAttributes(attrStr, el);
      parent.appendChild(el);
      if (!selfClosing && !voidTags.has(el.tagName)) {
        stack.push(el);
      }
    } else if (textChunk && textChunk.trim()) {
      parent.appendChild(new FakeTextNode(textChunk));
    }
  }
}

function createFakeEvent(type: string, target: FakeNode, key?: string): FakeEvent {
  const evt: FakeEvent = {
    type,
    key,
    target,
    currentTarget: null,
    bubbles: true,
    defaultPrevented: false,
    _stopped: false,
    preventDefault() {
      evt.defaultPrevented = true;
    },
    stopPropagation() {
      evt._stopped = true;
    },
  };
  return evt;
}

function extractBetween(source: string, startMarker: string, endMarker: string): string {
  const startIdx = source.indexOf(startMarker);
  if (startIdx < 0) {
    throw new Error(`Start marker not found: ${startMarker}`);
  }
  const endIdx = source.indexOf(endMarker, startIdx);
  if (endIdx < 0) {
    throw new Error(`End marker not found: ${endMarker}`);
  }
  return source.slice(startIdx, endIdx);
}

interface TestProduct {
  id: string;
  sku: string;
  name: string;
  baseUom: string;
  priceUom?: string;
  trackingMode?: 'NONE' | 'BATCH' | 'BATCH_EXPIRY' | 'SERIAL';
  allocationPolicy?: 'FEFO' | 'FIFO' | 'MANUAL';
  productQtyMode?: 'STANDARD' | 'VARIABLE';
  trackInventory?: boolean;
  availableQuantity: string;
  retailPrice: string;
  sellingPrice?: string;
  primaryBarcode?: string;
  barcodes?: Array<string | { barcode: string }>;
  categoryId?: string;
  categoryName?: string;
  imageUrl?: string;
}

function createPosHarness(options?: {
  products?: TestProduct[];
  categories?: Array<{ id: string; name: string; color?: string }>;
  serialsByProductId?: Record<string, Array<{ id: string; serialNumber: string; internalBarcode?: string; serialGroupId?: string; sellingPrice?: string }>>;
  batchesByProductId?: Map<string, Array<{ batchId: string; batchNumber: string; availableQty: string; sellingPrice?: string }>>;
  activeShift?: { id: string; status: string } | null;
}) {
  const rawHtml = readFileSync(resolve(WEB_PUBLIC, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

  const uomHelpers = extractBetween(
    rawHtml,
    'const CLIENT_UOM_CATALOG = {',
    '    function roundHalfEvenBigInt(',
  );
  const pastelFn = extractBetween(
    rawHtml,
    'function getSoftPastelBg(colorHex) {',
    "\n    if (typeof window !== 'undefined') {",
  );
  const posPipeline = extractBetween(
    rawHtml,
    '    let posCartActionSeq = 0;',
    '\n    async function openUnknownBarcodeModal',
  );
  const cartHelpers = extractBetween(
    rawHtml,
    '    function getTotalCartBaseQtyForProduct(productId, excludeIndex = -1) {',
    '\n    function changeCartItemUom(',
  );
  const addToCartSnippet = extractBetween(
    rawHtml,
    '    function addToCart(productId, sku, name, unitPrice, uomCode, trackInventory, availableQuantity, extraMeta = null) {',
    '\n    async function updateCartQty(',
  );

  const catalogContainer = new FakeElement('div');
  catalogContainer.id = 'posProductSectionsContainer';
  const serialSearchEl = new FakeElement('input');
  serialSearchEl.id = 'posSerialPickerSearchInput';
  const serialListEl = new FakeElement('div');
  serialListEl.id = 'posSerialPickerList';
  const mobileSelectEl = new FakeElement('select');
  mobileSelectEl.id = 'posMobileCategorySelect';

  let modalOpen = false;
  const toasts: Array<{ msg: string; type: string }> = [];
  const unknownBarcodeCalls: string[] = [];
  const resolveBarcodeCalls: string[] = [];
  let cartRenderCount = 0;

  const products = options?.products ?? [];
  const categories = options?.categories ?? [];
  const serialsByProductId = options?.serialsByProductId ?? {};

  const state = {
    warehouseId: 'wh-main-1',
    branchId: 'br-main-1',
    activeView: 'pos-checkout',
    activeShift: options && 'activeShift' in options ? options.activeShift : { id: 'shift-1', status: 'OPEN' },
    activeCheckoutKey: null as string | null,
    posCachedProducts: products,
    posCachedCategories: categories,
    posSelectedCategoryId: null as string | null,
    posSearchFilter: '',
    posProductsMap: new Map<string, TestProduct>(products.map((p) => [p.id, p])),
    posBatchesByProductId: options?.batchesByProductId ?? new Map(),
    posBatchBarcodeMap: new Map(),
    cart: [] as Array<{
      productId: string;
      sku: string;
      name: string;
      unitPrice: string;
      qty: number;
      uomCode: string;
      serialId?: string | null;
      serialNumber?: string | null;
      batchId?: string | null;
      batchNumber?: string | null;
    }>,
    pricingSettings: { defaultBatchAllocationPolicy: 'FEFO' },
  };

  for (const p of products) {
    if (p.sku) state.posProductsMap.set(p.sku.toLowerCase(), p);
    if (p.primaryBarcode) state.posProductsMap.set(p.primaryBarcode.toLowerCase(), p);
  }

  const fakeDocument = {
    getElementById(id: string): FakeElement | null {
      if (id === 'posProductSectionsContainer') return catalogContainer;
      if (id === 'posSerialPickerList') return modalOpen ? serialListEl : null;
      if (id === 'posSerialPickerSearchInput') return modalOpen ? serialSearchEl : null;
      if (id === 'posMobileCategorySelect') return mobileSelectEl;
      return null;
    },
    querySelectorAll(selector: string): FakeElement[] {
      if (selector === '.pos-cat-pill') return [];
      return catalogContainer.querySelectorAll(selector);
    },
  };

  const sandbox: Record<string, unknown> = {
    Map,
    Set,
    Array,
    Math,
    Date,
    Promise,
    Number,
    String,
    Boolean,
    JSON,
    console,
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    Element: FakeElement,
    Node: FakeNode,
    state,
    document: fakeDocument,
    window: {} as Record<string, unknown>,
    escapeHtml: (s: unknown) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;'),
    resolveMediaUrl: (u: string) => u,
    formatQty: (q: unknown) => String(parseFloat(String(q ?? '0')) || 0),
    formatTenantMoney: (m: unknown) => `LKR ${(parseFloat(String(m ?? '0')) || 0).toFixed(2)}`,
    showToast: (msg: string, type: string) => {
      toasts.push({ msg, type });
    },
    playScanChime: () => {},
    renderPosCartPanel: () => {
      cartRenderCount += 1;
    },
    openShiftModal: () => {},
    openVariableQtyPosModal: () => {},
    openUnknownBarcodeModal: (code: string) => {
      unknownBarcodeCalls.push(code);
    },
    isDeviceOffline: () => false,
    normalizeClientBarcodeDigits: (s: string) => s.trim(),
    lastBarcodeScanTime: 0,
    lastScannedBarcode: '',
    openModal: (opts: { bodyHtml?: string }) => {
      modalOpen = true;
      if (opts?.bodyHtml) {
        serialListEl.innerHTML = '';
      }
    },
    closeModal: () => {
      modalOpen = false;
      (sandbox.window as Record<string, unknown>)._manualSerialSelectionContext = null;
    },
    apiFetch: async (url: string, fetchOpts?: { body?: string }) => {
      if (url.startsWith('/v1/inventory/serials')) {
        const match = /productId=([^&]+)/.exec(url);
        const pid = match?.[1] ? decodeURIComponent(match[1]) : '';
        return {
          data: serialsByProductId[pid] ?? [],
          pageInfo: { hasNextPage: false },
        };
      }
      if (url === '/v1/barcodes/resolve') {
        const raw = String(JSON.parse(fetchOpts?.body || '{}').rawBarcode || '');
        resolveBarcodeCalls.push(raw);
        const lower = raw.toLowerCase();
        for (const p of products) {
          if (p.primaryBarcode?.toLowerCase() === lower || p.sku.toLowerCase() === lower) {
            return {
              matchedBy: 'MANUFACTURER_PRODUCT_BARCODE',
              product: p,
              effectiveUnitPrice: p.retailPrice || p.sellingPrice || '0.0000',
              availableQuantityTotal: p.availableQuantity,
              fefoPreview: state.posBatchesByProductId.get(p.id) ?? [],
            };
          }
        }
        return { matchedBy: 'UNRESOLVED', product: null };
      }
      if (url.startsWith('/v1/pos/products/search')) {
        const match = /q=([^&]+)/.exec(url);
        const q = match?.[1] ? decodeURIComponent(match[1]).toLowerCase() : '';
        return products.filter((p) => {
          if (p.sku.toLowerCase() === q) return true;
          if (p.primaryBarcode?.toLowerCase() === q) return true;
          if (Array.isArray(p.barcodes)) {
            return p.barcodes.some((b) => (typeof b === 'string' ? b : b.barcode).toLowerCase() === q);
          }
          return false;
        });
      }
      return null;
    },
  };

  sandbox.window = Object.assign(sandbox.window as Record<string, unknown>, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(
    [uomHelpers, pastelFn, cartHelpers, addToCartSnippet, posPipeline].join('\n'),
    sandbox,
  );

  return {
    sandbox,
    state,
    catalogContainer,
    serialListEl,
    toasts,
    unknownBarcodeCalls,
    resolveBarcodeCalls,
    getCartRenderCount: () => cartRenderCount,
    renderCatalog: () => (sandbox.renderPosProductSections as () => void)(),
    filterCategory: (catId: string | null) => (sandbox.filterPosCategory as (c: string | null) => void)(catId),
    executeScan: (code: string) => (sandbox.executeBarcodeScan as (c: string) => Promise<void>)(code),
    verifyBatchBg: (prod: TestProduct, batchId: string) =>
      (sandbox.verifyPosBatchStockInBackground as (p: TestProduct, id: string) => void)(prod, batchId),
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

describe('@nexstock/web — POS Product Card Click & Cart Integration (BUG-DESKTOP-POS-001)', () => {
  const sampleCategories = [
    { id: 'cat-elec', name: 'Electronics', color: '#3b82f6' },
    { id: 'cat-acc', name: 'Accessories', color: '#10b981' },
  ];

  const prodMouse: TestProduct = {
    id: '11111111-1111-4111-8111-111111111111',
    sku: 'ELEC-MOUSE-01',
    name: 'Wireless Bluetooth Mouse',
    baseUom: 'PCS',
    trackingMode: 'NONE',
    trackInventory: true,
    availableQuantity: '12',
    retailPrice: '3500.0000',
    primaryBarcode: '890000000001',
    categoryId: 'cat-elec',
    categoryName: 'Electronics',
  };

  const prodCable: TestProduct = {
    id: '22222222-2222-4222-8222-222222222222',
    sku: 'ACC-USBC-01',
    name: 'USB-C Braided Cable',
    baseUom: 'PCS',
    trackingMode: 'NONE',
    trackInventory: true,
    availableQuantity: '2',
    retailPrice: '1250.0000',
    primaryBarcode: '890000000002',
    categoryId: 'cat-acc',
    categoryName: 'Accessories',
  };

  const prodSerial: TestProduct = {
    id: '33333333-3333-4333-8333-333333333333',
    sku: 'SER-PHONE-01',
    name: 'Smartphone Pro',
    baseUom: 'PCS',
    trackingMode: 'SERIAL',
    trackInventory: true,
    availableQuantity: '2',
    retailPrice: '125000.0000',
    categoryId: 'cat-elec',
    categoryName: 'Electronics',
  };

  const prodBatch: TestProduct = {
    id: '44444444-4444-4444-8444-444444444444',
    sku: 'BAT-COFFEE-01',
    name: 'Roasted Coffee Beans',
    baseUom: 'PCS',
    trackingMode: 'BATCH',
    allocationPolicy: 'FEFO',
    trackInventory: true,
    availableQuantity: '5',
    retailPrice: '2400.0000',
    primaryBarcode: '890000000004',
    categoryId: 'cat-acc',
    categoryName: 'Accessories',
  };

  it('1. Ordinary product card click (including on nested child elements) adds one product to cart', async () => {
    const h = createPosHarness({ products: [prodMouse, prodCable], categories: sampleCategories });
    h.renderCatalog();

    const cards = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]');
    expect(cards).toHaveLength(2);

    const mouseCard = cards.find((c) => c.getAttribute('data-product-id') === prodMouse.id)!;
    const nestedTitle = mouseCard.querySelector('.pos-product-name-clamp')!;
    expect(nestedTitle).toBeTruthy();

    // Click on child element bubbles to #posProductSectionsContainer delegated listener
    mouseCard.dispatchEvent(createFakeEvent('click', nestedTitle));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.productId).toBe(prodMouse.id);
    expect(h.state.cart[0]?.qty).toBe(1);
    expect(h.state.cart[0]?.unitPrice).toBe('3500.0000');
    expect(h.getCartRenderCount()).toBe(1);
  });

  it('2. Clicking different product cards adds each corresponding product accurately', async () => {
    const h = createPosHarness({ products: [prodMouse, prodCable], categories: sampleCategories });
    h.renderCatalog();

    const cards = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]');
    const mouseCard = cards.find((c) => c.getAttribute('data-product-id') === prodMouse.id)!;
    const cableCard = cards.find((c) => c.getAttribute('data-product-id') === prodCable.id)!;

    mouseCard.dispatchEvent(createFakeEvent('click', mouseCard));
    cableCard.dispatchEvent(createFakeEvent('click', cableCard));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(2);
    expect(h.state.cart.map((l) => [l.productId, l.qty, l.unitPrice])).toEqual([
      [prodMouse.id, 1, '3500.0000'],
      [prodCable.id, 1, '1250.0000'],
    ]);
  });

  it('3. Clicking a dynamically rendered card added after initial render works', async () => {
    const h = createPosHarness({ products: [prodMouse], categories: sampleCategories });
    h.renderCatalog();

    // Dynamically add a new product to catalog and re-render
    h.state.posCachedProducts.push(prodCable);
    h.renderCatalog();

    const cableCard = h.catalogContainer
      .querySelectorAll('.pos-product-card[data-product-id]')
      .find((c) => c.getAttribute('data-product-id') === prodCable.id)!;
    expect(cableCard).toBeTruthy();

    cableCard.dispatchEvent(createFakeEvent('click', cableCard));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.productId).toBe(prodCable.id);
  });

  it('4. Clicking after a catalog search filter works', async () => {
    const h = createPosHarness({ products: [prodMouse, prodCable], categories: sampleCategories });
    h.renderCatalog();

    h.state.posSearchFilter = 'braided';
    h.renderCatalog();

    const visibleCards = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]');
    expect(visibleCards).toHaveLength(1);
    expect(visibleCards[0]?.getAttribute('data-product-id')).toBe(prodCable.id);

    visibleCards[0]!.dispatchEvent(createFakeEvent('click', visibleCards[0]!));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.productId).toBe(prodCable.id);
  });

  it('5. Clicking after category changes works', async () => {
    const h = createPosHarness({ products: [prodMouse, prodCable], categories: sampleCategories });
    h.renderCatalog();

    h.filterCategory('cat-acc');
    let visibleCards = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]');
    expect(visibleCards).toHaveLength(1);
    expect(visibleCards[0]?.getAttribute('data-product-id')).toBe(prodCable.id);

    visibleCards[0]!.dispatchEvent(createFakeEvent('click', visibleCards[0]!));
    await flushMicrotasks();

    h.filterCategory(null);
    visibleCards = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]');
    expect(visibleCards).toHaveLength(2);
    const mouseCard = visibleCards.find((c) => c.getAttribute('data-product-id') === prodMouse.id)!;
    mouseCard.dispatchEvent(createFakeEvent('click', mouseCard));
    await flushMicrotasks();

    expect(h.state.cart.map((l) => l.productId)).toEqual([prodCable.id, prodMouse.id]);
  });

  it('6. Repeated re-renders do not duplicate click or keydown event listeners', async () => {
    const h = createPosHarness({ products: [prodMouse, prodCable], categories: sampleCategories });

    for (let i = 0; i < 6; i += 1) {
      h.renderCatalog();
    }

    expect(h.catalogContainer.listeners.get('click')).toHaveLength(1);
    expect(h.catalogContainer.listeners.get('keydown')).toHaveLength(1);

    const mouseCard = h.catalogContainer
      .querySelectorAll('.pos-product-card[data-product-id]')
      .find((c) => c.getAttribute('data-product-id') === prodMouse.id)!;
    mouseCard.dispatchEvent(createFakeEvent('click', mouseCard));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.qty).toBe(1);
  });

  it('7. One physical click does not add duplicate cart lines unexpectedly and increments existing line quantity by 1 on second click', async () => {
    const h = createPosHarness({ products: [prodMouse], categories: sampleCategories });
    h.renderCatalog();

    const mouseCard = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]')[0]!;
    const textChild = mouseCard.querySelector('.pos-product-price')!.childNodes[0]!;

    // Simulate click landing on a text node inside price span
    mouseCard.dispatchEvent(createFakeEvent('click', textChild));
    await flushMicrotasks();
    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.qty).toBe(1);

    // Second ordinary click merges into the same cart line at qty 2
    mouseCard.dispatchEvent(createFakeEvent('click', mouseCard));
    await flushMicrotasks();
    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.qty).toBe(2);
  });

  it('8. Stock validation rejects unavailable quantities when product stock limit is reached', async () => {
    const h = createPosHarness({ products: [prodCable], categories: sampleCategories });
    h.renderCatalog();

    const cableCard = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]')[0]!;
    // prodCable has availableQuantity = 2
    cableCard.dispatchEvent(createFakeEvent('click', cableCard));
    cableCard.dispatchEvent(createFakeEvent('click', cableCard));
    cableCard.dispatchEvent(createFakeEvent('click', cableCard));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.qty).toBe(2);
    expect(h.toasts.some((t) => t.msg.includes('stock limit reached'))).toBe(true);
  });

  it('9. SERIAL product click opens serial picker modal and preserves individual serial selection rules', async () => {
    const h = createPosHarness({
      products: [prodSerial],
      categories: sampleCategories,
      serialsByProductId: {
        [prodSerial.id]: [
          { id: 'ser-101', serialNumber: 'SN-PRO-101', internalBarcode: 'NB-S101', sellingPrice: '125000.0000' },
          { id: 'ser-102', serialNumber: 'SN-PRO-102', internalBarcode: 'NB-S102', sellingPrice: '125000.0000' },
        ],
      },
    });
    h.renderCatalog();

    const serialCard = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]')[0]!;
    serialCard.dispatchEvent(createFakeEvent('click', serialCard));
    await flushMicrotasks();

    const serialButtons = h.serialListEl.querySelectorAll('button[data-serial-idx]');
    expect(serialButtons).toHaveLength(2);

    // Click first serial unit
    serialButtons[0]!.dispatchEvent(createFakeEvent('click', serialButtons[0]!));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.serialId).toBe('ser-101');
    expect(h.state.cart[0]?.qty).toBe(1);

    // Click card again and select second distinct serial unit -> adds second 1-qty cart line
    serialCard.dispatchEvent(createFakeEvent('click', serialCard));
    await flushMicrotasks();
    const secondButtons = h.serialListEl.querySelectorAll('button[data-serial-idx]');
    secondButtons[1]!.dispatchEvent(createFakeEvent('click', secondButtons[1]!));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(2);
    expect(h.state.cart.map((l) => l.serialId)).toEqual(['ser-101', 'ser-102']);
  });

  it('10. Barcode scan input continues to work alongside catalog clicks and FEFO batch background verification does not throw', async () => {
    const batchMap = new Map([
      [
        prodBatch.id,
        [{ batchId: 'batch-1', batchNumber: 'B-001', availableQty: '5', sellingPrice: '2400.0000' }],
      ],
    ]);
    const h = createPosHarness({
      products: [prodMouse, prodBatch],
      categories: sampleCategories,
      batchesByProductId: batchMap,
    });
    h.renderCatalog();

    // Click batch product -> uses addNextFefoBatchLineSync + verifyPosBatchStockInBackground
    const batchCard = h.catalogContainer
      .querySelectorAll('.pos-product-card[data-product-id]')
      .find((c) => c.getAttribute('data-product-id') === prodBatch.id)!;
    batchCard.dispatchEvent(createFakeEvent('click', batchCard));
    await flushMicrotasks();

    expect(h.state.cart).toHaveLength(1);
    expect(h.state.cart[0]?.batchId).toBe('batch-1');
    expect(h.resolveBarcodeCalls).toContain('890000000004');

    // Barcode scan on regular product adds it cleanly
    await h.executeScan('890000000001');
    expect(h.state.cart).toHaveLength(2);
    expect(h.state.cart[1]?.productId).toBe(prodMouse.id);
  });

  it('11. Keyboard Enter and Space interactions on product cards add product to cart', async () => {
    const h = createPosHarness({ products: [prodMouse, prodCable], categories: sampleCategories });
    h.renderCatalog();

    const cards = h.catalogContainer.querySelectorAll('.pos-product-card[data-product-id]');
    const mouseCard = cards.find((c) => c.getAttribute('data-product-id') === prodMouse.id)!;
    const cableCard = cards.find((c) => c.getAttribute('data-product-id') === prodCable.id)!;

    const enterEvt = createFakeEvent('keydown', mouseCard, 'Enter');
    mouseCard.dispatchEvent(enterEvt);
    expect(enterEvt.defaultPrevented).toBe(true);

    const spaceEvt = createFakeEvent('keydown', cableCard, ' ');
    cableCard.dispatchEvent(spaceEvt);
    expect(spaceEvt.defaultPrevented).toBe(true);

    const ignoreEvt = createFakeEvent('keydown', mouseCard, 'ArrowDown');
    mouseCard.dispatchEvent(ignoreEvt);
    expect(ignoreEvt.defaultPrevented).toBe(false);

    await flushMicrotasks();
    expect(h.state.cart.map((l) => l.productId)).toEqual([prodMouse.id, prodCable.id]);
  });

  it('12. Source guards confirm handlePosProductCardClick and verifyPosBatchStockInBackground restore cartGen without stray item.serialId', () => {
    const rawHtml = readFileSync(resolve(WEB_PUBLIC, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
    const clickFn = extractBetween(
      rawHtml,
      'async function handlePosProductCardClick(productId, cardEl = null) {',
      '\n    function renderPosProductCardsHtml(',
    );
    const bgVerifyFn = extractBetween(
      rawHtml,
      'function verifyPosBatchStockInBackground(product, allocatedBatchId) {',
      '\n    async function openPosManualBatchSelectModal(',
    );

    expect(clickFn).toContain('const cartGen = posCartGeneration;');
    expect(clickFn).not.toContain('item.serialId');
    expect(bgVerifyFn).toContain('const cartGen = posCartGeneration;');
    expect(bgVerifyFn).not.toContain('item.serialId');
  });
});
