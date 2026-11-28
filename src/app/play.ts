// The scripted sample meeting for "Play sample meeting" (Home > Settings > Demo tools, or ?play).
// Each line is typed into the same path as speech; wait is the pause after it in ms.
export interface PlayStep { say: string; wait: number }

const SLOW = 1500, FAST = 450;
const s = (say: string, wait = SLOW): PlayStep => ({ say, wait });

export const PLAY_SCRIPT: PlayStep[] = [
  s('meeting modalu pettu'),
  // roll call, 12 members in the order of the sample group: Rani and Mary are absent
  ...['unnanu', 'unnanu', 'unnanu'].map((x) => s(x)),
  ...['unnanu', 'unnanu', 'unnanu', 'unnanu', 'unnanu', 'raaledu', 'raaledu', 'unnanu', 'unnanu'].map((x) => s(x, FAST)),
  // a saved turn moves on to the next member by itself, so no "tarvati" after a save
  // Saraswathi: everything as due
  s('sare'), s('sare', 2200),
  // Lakshmi: amounts said, then one correction at the read-back
  s('podupu vanda, vaayida veyyi, vaddi debbai', 2000), s('vanda kaadu, rendu vandalu', 2200), s('sare', 2200),
  // Padma: savings 50 is short, the read-back says how much
  s('podupu yabhai, vaayida 500, vaddi 50', 3000), s('sare', 3200),
  // Ramanamma says only savings; the instalment and interest are filled with what is due
  s('podupu yabhai', 2500), s('sare', 2200),
  // the other six turns, filled fast
  ...Array.from({ length: 6 }, () => [s('sare', 1500), s('sare', 1800)]).flat(),
  // loan to Venkayamma
  s('appulu'), s('Venkayamma'), s('naaku padi vela appu kavali, mekala kosam', 2000), s('padi nelalu'), s('ivvandi', 1800), s('sare', 1500), s('tarvati', 2500),
  // close: enter the synthetic counted withdrawal, read it back, then lock.
  s('cash counted withdraw 4850', 2500), s('sare', 3000),
];
