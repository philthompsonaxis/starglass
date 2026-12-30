// How strongly the screens react to what happens to the ship: one choice for every screen, kept on the gaming PC.
import { keep } from './keep.js';
import { cleanLiving, STRENGTHS, KINDS } from '../public/living-rules.js';

export function create({ dataDir, broadcast }) {
  const kept = keep(dataDir, 'living.json', cleanLiving); let shows = 0;
  return {
    api: {
      'GET /api/living': () => kept.value,
      /** { strength, effects }: what is left out stays as it is. */
      'POST /api/living': (body) => {
        if (body.strength != null && !(typeof body.strength === 'string' && Object.hasOwn(STRENGTHS, body.strength))) throw new Error('Choose Off, Calm or Full.');
        for (const [kind, on] of Object.entries(body.effects ?? {})) if (!Object.hasOwn(KINDS, kind) || typeof on !== 'boolean') throw new Error('That effect is not known.');
        kept.set(cleanLiving({ strength: body.strength ?? kept.value.strength, effects: { ...kept.value.effects, ...body.effects } }));
        broadcast('living', kept.value);
        return kept.value;
      },
      /** Plays one effect on every open screen. The number tells the screens a new one from an old message. */
      'POST /api/living/play': (body) => {
        if (!Object.hasOwn(KINDS, String(body.kind))) throw new Error('That effect is not known.');
        if (kept.value.strength === 'off') throw new Error('The effects are off. Choose Calm or Full first.');
        broadcast('living', { ...kept.value, play: { id: `${process.pid}-${Date.now()}-${++shows}`, kind: body.kind } });
        return {};
      },
    },
    events: () => ({ living: kept.value }),
  };
}
