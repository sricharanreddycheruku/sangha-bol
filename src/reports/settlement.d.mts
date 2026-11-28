export interface SettlementMember { id: string; savings: number; outstanding: number }
export interface SettlementRow { id: string; savings: number; payout: number; difference: number }
export interface SettlementPreview { pool: number; totalSavings: number; difference: number; rows: SettlementRow[] }
export function settlementPreview(rows: readonly SettlementMember[], pool: number): SettlementPreview | null;
export function parsePool(text: string): number | null;
