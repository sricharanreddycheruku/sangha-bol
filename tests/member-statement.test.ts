import { describe, it, expect } from 'vitest';
import { memberStatement } from '../src/reports/member-statement.mjs';
const group = { members: [{ id:'a', openingSavings:50, openingLoan:200, instalment:100 }] };
const event = (type: string, id: string, values: Record<string, unknown>, patch: Record<string, unknown> = {}) =>
  ({ id, type, member: type==='start'||type==='close'?null:'a', meetingId:'m1', values, hash:id.padEnd(64,'0'), corrects:null, ...patch });
describe('member statement replay', () => {
  it('matches balances including opening amounts and capped principal', () => {
    const log=[event('start','s',{date:'2026-11-01'}),event('turn','t',{savings:100,principal:300,interest:10,fine:0}),event('close','c',{})] as never;
    expect(memberStatement(group as never,log,'a',{savingsTotal:150,loanOutstanding:0})).toMatchObject({
      totals:{savings:100,principalRecorded:300,principalApplied:200}, closingSavings:150, closingLoan:0
    });
  });
  it('refuses to produce a statement if a running balance cannot match replay', () => {
    const log=[event('start','s',{date:'2026-11-01'}),event('close','c',{})] as never;
    expect(memberStatement(group as never,log,'a',{savingsTotal:51,loanOutstanding:200})).toBeNull();
  });
});
