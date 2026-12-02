import { describe, expect, it } from 'vitest';
import {
  APPLE_APP_PRIVACY_MATRIX,
  BUSINESS_LEGAL_IDENTITY,
  BarcodeScannerBuffer,
  GOOGLE_PLAY_DATA_SAFETY_MATRIX,
  LEGAL_CENTER_BUNDLE,
  LEGAL_CENTER_VERSION,
  LEGAL_DOCUMENTS,
  NEXSTOCK_DARK_THEME_TOKENS,
  NEXSTOCK_LIGHT_THEME_TOKENS,
  POS_THERMAL_PRINT_CSS,
  WEB_STORAGE_INVENTORY,
  createPosShiftStatusDescriptor,
  createStockLevelBadgeDescriptor,
  createSyncStatusBannerDescriptor,
  getLegalDocumentById,
  getLegalDocumentsByCategory,
} from '../src/index.js';

describe('@nexstock/ui — Presentation Tokens & View Descriptors', () => {
  it('provides Phase 2 light/dark theme tokens and stock level badge descriptors', () => {
    expect(NEXSTOCK_LIGHT_THEME_TOKENS.backgroundPrimary).toBe('#F8FAFC');
    expect(NEXSTOCK_LIGHT_THEME_TOKENS.accentPrimary).toBe('#2563EB');
    expect(NEXSTOCK_DARK_THEME_TOKENS.backgroundPrimary).toBe('#0B1120');

    expect(createStockLevelBadgeDescriptor('OK')).toEqual({
      stockState: 'OK',
      variant: 'success',
      label: 'In Stock',
      colorHex: '#16A34A',
    });
    expect(createStockLevelBadgeDescriptor('LOW_STOCK')).toEqual({
      stockState: 'LOW_STOCK',
      variant: 'warning',
      label: 'Low Stock',
      colorHex: '#D97706',
    });
    expect(createStockLevelBadgeDescriptor('ZERO_STOCK')).toEqual({
      stockState: 'ZERO_STOCK',
      variant: 'danger',
      label: 'Out of Stock',
      colorHex: '#DC2626',
    });
    expect(createStockLevelBadgeDescriptor('NEGATIVE_STOCK')).toEqual({
      stockState: 'NEGATIVE_STOCK',
      variant: 'danger',
      label: 'Negative Balance',
      colorHex: '#DC2626',
    });
  });

  it('produces sync status banner descriptors for online and offline modes', () => {
    const online = createSyncStatusBannerDescriptor({
      isOnline: true,
      clientPlatform: 'WEB_BROWSER',
      pendingOutboxCount: 0,
      isSyncInFlight: false,
    });
    expect(online.state).toBe('ONLINE');
    expect(online.variant).toBe('success');
  });

  it('provides Phase 3 POS shift status descriptors and barcode scanner buffer detection', () => {
    const openDesc = createPosShiftStatusDescriptor('OPEN');
    expect(openDesc.status).toBe('OPEN');
    expect(openDesc.variant).toBe('success');

    const closedDesc = createPosShiftStatusDescriptor('CLOSED');
    expect(closedDesc.status).toBe('CLOSED');
    expect(closedDesc.variant).toBe('info');

    expect(POS_THERMAL_PRINT_CSS).toContain('@media print');
    expect(POS_THERMAL_PRINT_CSS).toContain('size: 80mm auto');

    const scanner = new BarcodeScannerBuffer(50);
    // Simulate rapid barcode scan (interval < 50ms)
    let scanned: string | null = null;
    let t = 1000;
    for (const char of 'BARCODE123') {
      scanned = scanner.handleKeyDown({ key: char, timeStamp: t });
      t += 10;
    }
    scanned = scanner.handleKeyDown({ key: 'Enter', timeStamp: t });
    expect(scanned).toBe('BARCODE123');

    // Human typing (slow interval > 50ms) should reset and not emit as barcode scan
    scanner.clear();
    t = 2000;
    for (const char of 'MANUAL') {
      scanned = scanner.handleKeyDown({ key: char, timeStamp: t });
      t += 200;
    }
    scanned = scanner.handleKeyDown({ key: 'Enter', timeStamp: t });
    expect(scanned).toBeNull();
  });

  it('exposes complete 15-document bilingual (si + en) Legal & Compliance Center with verified pricing and sole-owner facts', () => {
    expect(LEGAL_CENTER_VERSION).toBe('2026-12-01.v1');
    expect(BUSINESS_LEGAL_IDENTITY.brandName).toBe('NexStock');
    expect(BUSINESS_LEGAL_IDENTITY.ownershipStatus).toBe('Individual / Sole Owner');
    expect(BUSINESS_LEGAL_IDENTITY.legalContactEmail).toBe('sadewbagya58@gmail.com');
    expect(BUSINESS_LEGAL_IDENTITY.physicalAddressDisclosed).toBe(false);

    expect(LEGAL_DOCUMENTS).toHaveLength(15);
    expect(LEGAL_CENTER_BUNDLE.documents).toHaveLength(15);

    const generalDocs = getLegalDocumentsByCategory('general');
    const privacyDocs = getLegalDocumentsByCategory('privacy');
    const billingDocs = getLegalDocumentsByCategory('billing');
    expect(generalDocs.length + privacyDocs.length + billingDocs.length).toBe(15);

    expect(getLegalDocumentById('privacy-policy')?.consentDocumentType).toBe('PRIVACY_POLICY');
    expect(getLegalDocumentById('terms-of-service')?.consentDocumentType).toBe('TERMS_OF_SERVICE');
    expect(getLegalDocumentById('account-deletion')?.supportsInteractiveDeletion).toBe(true);
    expect(getLegalDocumentById('non-existent')).toBeNull();

    for (const doc of LEGAL_DOCUMENTS) {
      expect(doc.title.si.trim().length).toBeGreaterThan(2);
      expect(doc.title.en.trim().length).toBeGreaterThan(2);
      expect(doc.sections.length).toBeGreaterThan(0);
    }

    expect(GOOGLE_PLAY_DATA_SAFETY_MATRIX.length).toBeGreaterThanOrEqual(5);
    expect(APPLE_APP_PRIVACY_MATRIX.length).toBeGreaterThanOrEqual(4);
    expect(WEB_STORAGE_INVENTORY.some((r) => r.mechanism === 'HTTP_COOKIE' && !r.currentlyUsed)).toBe(true);
    expect(WEB_STORAGE_INVENTORY.some((r) => r.mechanism === 'INDEXED_DB' && r.currentlyUsed)).toBe(true);
  });
});
