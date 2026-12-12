import { expect, test } from 'vitest';
import { asksCluster, clusterRow, clusterSpoken, inOrder, rowSpoken, sampleNeighbours } from '../src/cluster';
import { LANGS } from '../src/lang';
import { sampleGroup } from '../src/sample';

const today = '2026-12-13';
const rows = () => inOrder([clusterRow('main', sampleGroup(), [], today), ...sampleNeighbours(today).map((b) => clusterRow(b.id, b.group, b.log, today))]);

test('groups that need help come first, each with the reason from its books', () => {
  const r = rows();
  expect(r.map((x) => [x.name.split(' ')[0], x.why.map((w) => w.key)])).toEqual([
    ['Jyothi', ['overdue']], ['Annapurna', ['late']], ['Sri', ['never']], ['Durga', []],
  ]);
  expect(r[0].why[0].v.names).toBe('Radha, Yellamma');
  expect(r[1].why[0].v.d).toBe(52);
  expect(r[3].grade).toBe('A');
});

test('a meeting left open since an earlier day is flagged, one open today is not', () => {
  const { group, log } = sampleNeighbours(today)[2];
  const open = log.slice(0, -1);
  expect(clusterRow('x', group, open, today).why.map((w) => w.key)).toEqual(['unclosed']);
  expect(clusterRow('x', group, open, '2026-12-04').why).toEqual([]);
});

test('the summary says the count, three groups at most, and the reasons, in every language', () => {
  const said = clusterSpoken(rows());
  expect(said.en).toBe('4 groups. 3 need help. Jyothi Mahila Sangham: Behind on loans: Radha, Yellamma. Annapurna Podupu Sangham: No meeting for 52 days. Sri Lakshmi Podupu Sangham: No meeting yet.');
  for (const l of LANGS) { expect(said[l]).toContain('Yellamma'); expect(said[l]).not.toMatch(/[{}]|undefined/); }
  expect(clusterSpoken([rows()[3]]).en).toBe('1 group. All are doing well.');
  expect(rowSpoken(rows()[3]).en).toContain('Doing well');
});

test('the question is understood in each main language and normal meeting talk is not taken for it', () => {
  for (const q of ['which groups need help', 'show all groups', 'ఏ సంఘానికి సహాయం కావాలి', 'అన్ని సంఘాలు చూపించు', 'किस समूह को मदद चाहिए', 'सभी समूह दिखाओ']) expect(asksCluster(q), q).toBe(true);
  for (const q of ['start meeting', 'మీటింగ్ మొదలుపెట్టు', 'पद्मा बचत सौ', 'who is left', 'sangham meeting modalu pettu']) expect(asksCluster(q), q).toBe(false);
});
