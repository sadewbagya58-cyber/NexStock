import type { ReceiptResponse } from '@nexstock/contracts';

export interface FormatReceiptInput {
  readonly businessName: string;
  readonly shopDisplayName?: string | null | undefined;
  readonly branchName: string;
  readonly branchCode?: string | null | undefined;
  readonly branchAddress?: string | null | undefined;
  readonly branchPhone?: string | null | undefined;
  readonly branchCity?: string | null | undefined;
  readonly branchEmail?: string | null | undefined;
  readonly registerCode: string;
  readonly invoiceNumber: string;
  readonly cashierName: string;
  readonly createdAt: Date;
  readonly timezone?: string | undefined;
  readonly locale?: string | undefined;
  readonly currencyCode: string;
  readonly lines: ReadonlyArray<{
    sku: string;
    name: string;
    quantity: string;
    uomCode: string;
    unitPrice: string;
    discountAmount: string;
    taxAmount: string;
    lineTotal: string;
    unitCostSnapshot?: string;
    batchId?: string | null;
    serialId?: string | null;
    serialGroupId?: string | null;
    serialNumber?: string | null;
    serialInternalBarcode?: string | null;
    originalEnteredQty?: string | null;
    originalUomCode?: string | null;
    conversionFactorToBase?: string | null;
    normalizedBaseQty?: string | null;
    priceUom?: string | null;
    pricePerPriceUom?: string | null;
    entrySource?: string;
  }>;
  readonly subtotalAmount: string;
  readonly discountAmount: string;
  readonly taxAmount: string;
  readonly grandTotal: string;
  readonly payments: ReadonlyArray<{
    method: string;
    amount: string;
    tenderedAmount: string;
    changeAmount: string;
  }>;
  readonly changeGiven: string;
  readonly notes?: string | null | undefined;
}

export function formatReceiptData(input: FormatReceiptInput): ReceiptResponse {
  const tz = input.timezone || 'UTC';
  const loc = input.locale || 'en-US';

  let formattedTimestamp: string;
  try {
    formattedTimestamp = new Intl.DateTimeFormat(loc, {
      timeZone: tz,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(input.createdAt);
  } catch {
    formattedTimestamp = input.createdAt.toISOString();
  }

  return {
    businessName: input.businessName,
    ...(input.shopDisplayName !== undefined ? { shopDisplayName: input.shopDisplayName } : {}),
    branchName: input.branchName,
    ...(input.branchCode !== undefined ? { branchCode: input.branchCode } : {}),
    ...(input.branchAddress !== undefined ? { branchAddress: input.branchAddress } : {}),
    ...(input.branchPhone !== undefined ? { branchPhone: input.branchPhone } : {}),
    ...(input.branchCity !== undefined ? { branchCity: input.branchCity } : {}),
    ...(input.branchEmail !== undefined ? { branchEmail: input.branchEmail } : {}),
    registerCode: input.registerCode,
    invoiceNumber: input.invoiceNumber,
    cashierName: input.cashierName,
    formattedTimestamp,
    currencyCode: input.currencyCode,
    lines: input.lines.map((l) => ({
      sku: l.sku,
      name: l.name,
      quantity: l.quantity,
      uomCode: l.uomCode,
      unitPrice: l.unitPrice,
      discountAmount: l.discountAmount,
      taxAmount: l.taxAmount,
      lineTotal: l.lineTotal,
      ...(l.unitCostSnapshot !== undefined ? { unitCostSnapshot: l.unitCostSnapshot } : {}),
      ...(l.batchId !== undefined ? { batchId: l.batchId } : {}),
      ...(l.serialId !== undefined ? { serialId: l.serialId } : {}),
      ...(l.serialGroupId !== undefined ? { serialGroupId: l.serialGroupId } : {}),
      ...(l.serialNumber !== undefined ? { serialNumber: l.serialNumber } : {}),
      ...(l.serialInternalBarcode !== undefined
        ? { serialInternalBarcode: l.serialInternalBarcode }
        : {}),
      ...(l.originalEnteredQty !== undefined ? { originalEnteredQty: l.originalEnteredQty } : {}),
      ...(l.originalUomCode !== undefined ? { originalUomCode: l.originalUomCode } : {}),
      ...(l.conversionFactorToBase !== undefined ? { conversionFactorToBase: l.conversionFactorToBase } : {}),
      ...(l.normalizedBaseQty !== undefined ? { normalizedBaseQty: l.normalizedBaseQty } : {}),
      ...(l.priceUom !== undefined ? { priceUom: l.priceUom } : {}),
      ...(l.pricePerPriceUom !== undefined ? { pricePerPriceUom: l.pricePerPriceUom } : {}),
      ...(l.entrySource !== undefined ? { entrySource: l.entrySource } : {}),
    })),
    subtotalAmount: input.subtotalAmount,
    discountAmount: input.discountAmount,
    taxAmount: input.taxAmount,
    grandTotal: input.grandTotal,
    payments: input.payments.map((p) => ({
      method: p.method,
      amount: p.amount,
      tenderedAmount: p.tenderedAmount,
      changeAmount: p.changeAmount,
    })),
    changeGiven: input.changeGiven,
    notes: input.notes ?? null,
  };
}
