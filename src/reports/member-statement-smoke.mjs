import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memberStatement } from './member-statement.mjs';
const group = { members: [{ id:'a', openingSavings:50, openingLoan:200, instalment:100 }] };
const entry = (type, id, values, patch={}) => ({ id, type, member: type==='start'||type==='close'?null:'a', meetingId:'m1', values, hash:id.padEnd(64,'0'), corrects:null, ...patch });
const start = entry('start','s',{date:'2026-11-01'});
const payment = entry('turn','t',{savings:100,principal:80,interest:10,fine:0});
const loan = entry('loan','l',{amount:300,months:3,decision:'given',instalment:100,rate:0.02,vote:{rule:'majority_present',present:5,support:3,oppose:1,abstain:1}});
const close = entry('close','c',{});
test('rebuilds opening, payment and disbursement balances exactly', () => {
  const result=memberStatement(group,[start,payment,loan,close],'a',{savingsTotal:150,loanOutstanding:420});
  assert.equal(result.openingSavings,50);
  assert.equal(result.openingLoan,200);
  assert.equal(result.closingSavings,150);
  assert.equal(result.closingLoan,420);
  assert.deepEqual(result.totals,{savings:100,principalRecorded:80,principalApplied:80,interest:10,fine:0,loansDisbursed:300});
  assert.equal(result.rows[0].loanBalance,120);
  assert.equal(result.rows[1].loanBalance,420);
  assert.equal(result.rows[1].rate,0.02);
  assert.deepEqual(result.rows[1].vote,{rule:'majority_present',present:5,support:3,oppose:1,abstain:1});
  assert.equal(result.allMeetingsClosed,true);
});
test('excludes superseded turns and marks the effective correction', () => {
  const old=entry('turn','old',{savings:100,principal:100,interest:0,fine:0});
  const corrected=entry('turn','new',{savings:50,principal:50,interest:0,fine:0},{corrects:'old'});
  const result=memberStatement(group,[start,old,corrected,close],'a',{savingsTotal:100,loanOutstanding:150});
  assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].entry.id,'new');
  assert.equal(result.rows[0].corrected,true);
  assert.equal(result.rows[0].corrects,'old');
  assert.equal(result.rows[0].replacedEntry.id,'old');
  assert.equal(result.correctionCount,1);
});
test('reports recorded overpayment separately from principal actually applied', () => {
  const over=entry('turn','over',{savings:0,principal:300,interest:0,fine:0});
  const result=memberStatement(group,[start,over,close],'a',{savingsTotal:50,loanOutstanding:0});
  assert.equal(result.rows[0].principalRecorded,300);
  assert.equal(result.rows[0].principalApplied,200);
  assert.equal(result.totals.principalApplied,200);
  assert.equal(result.closingLoan,0);
});
test('does not export when a meeting remains open or replayed balances disagree', () => {
  const open=memberStatement(group,[start,payment],'a',{savingsTotal:150,loanOutstanding:120});
  assert.equal(open.allMeetingsClosed,false);
  assert.equal(memberStatement(group,[start,payment,close],'a',{savingsTotal:151,loanOutstanding:120}),null);
  assert.equal(memberStatement(group,[start,payment,close],'missing',{savingsTotal:0,loanOutstanding:0}),null);
});
test('keeps loan history separate from refused or deferred requests', () => {
  const refused=entry('loan','r',{amount:300,months:3,decision:'refused'});
  const deferred=entry('loan','d',{amount:300,months:3,decision:'next_month'});
  const result=memberStatement(group,[start,refused,deferred,close],'a',{savingsTotal:50,loanOutstanding:200});
  assert.equal(result.rows.length,0);
  assert.equal(result.totals.loansDisbursed,0);
});

test('refuses orphan, forward and cross-meeting correction references', () => {
  const current = entry('turn','new',{savings:50,principal:50,interest:0,fine:0},{corrects:'missing'});
  assert.equal(memberStatement(group,[start,current,close],'a',{savingsTotal:100,loanOutstanding:150}),null);
  const later = entry('turn','later',{savings:100,principal:100,interest:0,fine:0});
  const earlier = entry('turn','earlier',{savings:50,principal:50,interest:0,fine:0},{corrects:'later'});
  assert.equal(memberStatement(group,[start,earlier,later,close],'a',{savingsTotal:150,loanOutstanding:100}),null);
  const otherMeeting = entry('turn','old2',{savings:100,principal:100,interest:0,fine:0},{meetingId:'m2'});
  const cross = entry('turn','new2',{savings:50,principal:50,interest:0,fine:0},{corrects:'old2'});
  assert.equal(memberStatement(group,[start,otherMeeting,cross,close],'a',{savingsTotal:100,loanOutstanding:150}),null);
});

test('only well-formed majority tallies are included with loan disbursements', () => {
  const bad = entry('loan','bad',{amount:300,months:3,decision:'given',vote:{rule:'majority_present',present:4,support:2,oppose:1,abstain:1}});
  assert.equal(memberStatement(group,[start,bad,close],'a',{savingsTotal:50,loanOutstanding:500}),null);
});
