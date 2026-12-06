import type { Ctx } from '../app/ctx';
import { str } from './strings';
import { Icon } from '../app/icons';
import { ABOUT } from './aboutText';
import { EvalStrip } from '../features/EvalStrip';

/** Plain account of where the data lives, what leaves the phone and what has not been checked. */
export default function About({ ctx, onBack }: { ctx: Ctx; onBack(): void }) {
  const a = ABOUT[ctx.lang];
  return (
    <section className="about">
      <button className="back" onClick={onBack}><Icon name="back" /> {str('back', ctx.lang)}</button>
      <h1>{a.title}</h1>
      {a.sections.map((s) => (
        <div key={s.head} className={'card abt' + (s.unchecked ? ' unchecked' : '')}>
          <h2>{s.head}</h2>
          {s.unchecked
            ? <ul>{s.body.map((b) => <li key={b}>{b}</li>)}</ul>
            : s.body.map((b) => <p key={b}>{b}</p>)}
        </div>
      ))}
      <EvalStrip lang={ctx.lang} />
    </section>
  );
}
