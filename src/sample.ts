import type { Group, MemberDef } from './ledger';

const rows: [string, number, number][] = [
  ['Saraswathi', 3600, 0], ['Lakshmi', 3300, 7000], ['Padma', 2400, 5000], ['Ramanamma', 1800, 10000],
  ['Venkayamma', 3000, 0], ['Sujatha', 1200, 3000], ['Kavitha', 2700, 8000], ['Anjamma', 1500, 0],
  ['Rani', 2100, 4000], ['Mary', 3300, 6000], ['Fathima', 1900, 2000], ['Bhavani', 2600, 0],
];

export function sampleGroup(): Group {
  const members: MemberDef[] = rows.map(([name, s, l], i) => ({
    id: 'm' + (i + 1), name, code: 'M' + String(i + 1).padStart(2, '0'),
    openingSavings: s, openingLoan: l, instalment: l ? (name === 'Lakshmi' ? 1000 : Math.round(l / 10 / 10) * 10) : 0,
  }));
  return { name: 'Sri Lakshmi Podupu Sangham', lang: 'te', savingsAmount: 100, rate: 0.01, absenceFine: 0, members, sample: true };
}
