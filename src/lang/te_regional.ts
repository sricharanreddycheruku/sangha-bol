// Regional Telugu spoken forms: Telangana and Rayalaseema plurals ("నూర్లు", "ఎయ్యి"), Coastal and North Andhra spellings
// ("ఏభై"), and the Hindi and Urdu words Hyderabad speech mixes in ("సౌ", "సూద్", "బచత్") written in Telugu script.
// Matched as written only (exact), so the fuzzy matching of the main word tables is not touched.
import type { Syn } from '../parser';

const syn = (kind: Syn['kind'], key: string, words: string[]): Syn => ({ kind, key, words, exact: true });

const HINDI_NUMBERS: [string, string[]][] = [
  ['1', ['ఏక్']], ['2', ['దో']], ['3', ['తీన్']], ['4', ['చార్']], ['5', ['పాంచ్']], ['6', ['ఛే', 'ఛః']],
  ['7', ['సాత్']], ['8', ['ఆఠ్']], ['9', ['నౌ']], ['10', ['దస్']], ['20', ['బీస్']], ['25', ['పచీస్', 'పచ్చీస్']],
  ['30', ['తీస్']], ['40', ['చాలీస్']], ['50', ['పచాస్']], ['60', ['సాఠ్']], ['70', ['సత్తర్']], ['80', ['అస్సీ']], ['90', ['నబ్బే']],
];

export const TE_REGIONAL_SYNONYMS: Syn[] = [
  ...HINDI_NUMBERS.map(([k, w]) => syn('num', k, w)),
  syn('num', '50', ['ఏభై', 'ఏభయ్యి', 'ఏబై']),
  syn('mult', '100', ['నూర్', 'నూర్లు', 'సౌ']),
  syn('mult', '1000', ['ఎయ్యి', 'ఎయ్యిలు', 'eyyi', 'హజార్', 'హజార']),
  syn('field', 'interest', ['సూద్', 'సుద్', 'sood', 'sud']),
  syn('field', 'savings', ['బచత్']),
  syn('field', 'instalment', ['కిస్తు', 'కిస్తి', 'kistu', 'kisti']),
  syn('field', 'fine', ['జుర్మానా', 'జుర్మాన']),
  syn('cmd', 'months', ['మహీనే', 'మహినే', 'మహీనా', 'mahina', 'mahinon']),
  syn('cmd', 'want', ['కావాలె', 'కావాల', 'చాహియే', 'చాహిఏ']),
  syn('cmd', 'present', ['వచ్చిన', 'వచ్చినా', 'vachina']),
  syn('cmd', 'yes', ['అవునయ్యా', 'avunayya']),
  syn('cmd', 'absent', ['నహీ ఆయీ', 'నహీ ఆయా', 'ఆయీ నహీ', 'ఆయా నహీ']),
];

export const TE_REGIONAL_PURPOSES: Record<string, string> = {
  పెండ్లి: 'wedding', పెండ్లికి: 'wedding',
  భైంస: 'buffalo', భైంసల: 'buffalo', భైంసలు: 'buffalo',
  చదువుకు: 'education', చదువుకి: 'education',
};
