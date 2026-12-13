import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n';
import { LANGS } from '../src/lang';
import { navAsk, pageWords } from '../src/app/voiceNav';
import { rt } from '../src/reports/strings';
// @ts-expect-error plain server module
import { validateIntent } from '../intent.mjs';
// @ts-expect-error plain server module
import { validateMeeting } from '../api.mjs';

const open = (screen: string) => ({ action: 'open', screen });

describe('page commands', () => {
  it.each([
    ['go to settings', open('settings')], ['Settings.', open('settings')], ['open the settings page please', open('settings')],
    ['settings ki vellu', open('settings')], ['సెట్టింగ్స్ కి వెళ్ళు', open('settings')], ['సెట్టింగ్స్ ఓపెన్ చేయి', open('settings')], ['सेटिंग्स खोलो', open('settings')],
    ['go home', open('home')], ['take me to the home page', open('home')], ['home ki vellu', open('home')], ['హోమ్ పేజీకి వెళ్ళు', open('home')], ['होम पर जाओ', open('home')],
    ['show records', open('records')], ['రికార్డులు చూపించు', open('records')], ['रिकॉर्ड दिखाओ', open('records')],
    ['open reports', open('reports')], ['రిపోర్టులు తెరువు', open('reports')], ['show all groups', open('groups')], ['speech test', open('speechtest')],
    ['resume meeting', open('meeting')], ['resume the meeting', open('meeting')], ['continue meeting', open('meeting')], ['go to the meeting', open('meeting')],
    ['మీటింగ్ కొనసాగించు', open('meeting')], ['मीटिंग जारी रखो', open('meeting')],
    ['start meeting', { action: 'start' }], ['start a new meeting', { action: 'start' }], ['మీటింగ్ మొదలు పెట్టు', { action: 'start' }], ['मीटिंग शुरू करो', { action: 'start' }],
    ['go back', { action: 'back' }], ['back', { action: 'back' }], ['venakki vellu', { action: 'back' }], ['వెనక్కి వెళ్ళు', { action: 'back' }], ['वापस जाओ', { action: 'back' }], ['vapas jao', { action: 'back' }],
    ['scroll down', { action: 'scroll', to: 'down' }], ['go up', { action: 'scroll', to: 'up' }],
  ])('%s', (said, want) => { expect(navAsk(said, 'home')).toEqual(want); });

  it('opens each page by the name on its own button, in every language', () => {
    for (const l of LANGS) {
      expect(navAsk(t('settings', l), 'home'), l).toEqual(open('settings'));
      expect(navAsk(t('records', l), 'home'), l).toEqual(open('records'));
      expect(navAsk(rt('title', l), 'home'), l).toEqual(open('reports'));
      expect(navAsk(t('resume', l), 'home'), l).toEqual(open('meeting'));
      expect(navAsk(t('start', l), 'home'), l).toEqual({ action: 'start' });
    }
  });

  it('picks a tab on its own page', () => {
    expect(navAsk('voice', 'settings')).toEqual({ action: 'tab', tab: 'voice' });
    expect(navAsk('open the group tab', 'settings')).toEqual({ action: 'tab', tab: 'group' });
    expect(navAsk('show loans', 'reports')).toEqual({ action: 'tab', tab: 'loans' });
    expect(navAsk('show loans', 'home')).toBeNull();
  });

  const MONEY = ['Lakshmi home loan 5000', 'Lakshmi 100 savings', 'Savitri paid fully', 'go to Lakshmi', 'Lakshmi is at home', 'Radha went back home', 'give Lakshmi a loan', 'close the meeting', 'yes', 'no', 'everyone is present',
    'లక్ష్మి వంద పొదుపు', 'రాధ ఇంటికి వెళ్ళింది', 'సావిత్రి రాలేదు', 'लक्ष्मी सौ बचत', 'राधा घर गई', 'సీత పాత రికార్డు బుక్ తెచ్చింది', 'next', 'undo'];
  it.each(MONEY)('never leaves the page for: %s', (said) => {
    for (const on of ['home', 'live', 'records', 'settings']) { expect(navAsk(said, on)).toBeNull(); expect(navAsk(said, on, true)).toBeNull(); }
  });

  it('needs a going word in the meeting, where the mic is always open', () => {
    for (const said of ['records', 'home', 'back', 'meeting', 'group', 'హోమ్', 'रिकॉर्ड']) expect(navAsk(said, 'live', true), said).toBeNull();
    expect(navAsk('go home', 'live', true)).toEqual(open('home'));
    expect(navAsk('go to settings', 'live', true)).toEqual(open('settings'));
  });

  it('asks the online reader only about words that name a page', () => {
    expect(pageWords('could you take me to the settings')).toBe(true);
    expect(pageWords('Lakshmi paid 100')).toBe(false);
    expect(pageWords('home loan 5000')).toBe(false);
  });

  it('the server accepts only pages the app has', () => {
    expect(validateIntent({ action: 'open', screen: 'meeting' }, {})).toEqual(open('meeting'));
    expect(validateIntent({ action: 'open', screen: 'bank' }, {}).action).toBe('none');
    expect(validateIntent({ action: 'tab', tab: 'loans' }, {})).toEqual({ action: 'tab', tab: 'loans' });
    expect(validateMeeting({ kind: 'open', screen: 'home' }, [])).toEqual({ kind: 'open', screen: 'home' });
    expect(validateMeeting({ kind: 'open', screen: 'loan' }, [])).toBeNull();
  });
});
