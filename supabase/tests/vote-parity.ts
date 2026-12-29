// Skriver ut SQL som jämför nm_private.resolve_vote med src/game/rules.ts resolveVote på slumpade röster.
//   npx tsx supabase/tests/vote-parity.ts > /tmp/parity.sql   (run-local.sh gör det automatiskt)
import { Rng } from '../../src/engine/core';
import { resolveVote } from '../../src/game/rules';
import type { Ballot, VoteKind } from '../../src/game/types';

const rng = new Rng('parity');
const kinds: VoteKind[] = ['detain-only', 'choice', 'convict-only'];
const people = ['a', 'b', 'c', 'd'];
const rows: string[] = [];
for (let i = 0; i < 400; i++) {
  const kind = rng.pick(kinds);
  const eligible = 4 + Math.floor(rng.next() * 6);
  const n = Math.floor(rng.next() * (eligible + 1));
  const ballots: Ballot[] = Array.from({ length: n }, () => {
    const actions: Ballot['action'][] = kind === 'detain-only' ? ['detain'] : kind === 'convict-only' ? ['convict'] : ['keep', 'detain', 'convict'];
    const action = rng.pick(actions);
    return action === 'keep' ? { action } : { action, target: rng.pick(people) };
  });
  const expected = resolveVote(kind, ballots, eligible);
  const q = (x: unknown) => `'${JSON.stringify(x)}'::jsonb`;
  rows.push(`(${i}, '${kind}', ${q(ballots)}, ${eligible}, ${q(expected)})`);
}
console.log(`set role postgres;
do $$
declare r record; got jsonb; bad int := 0;
begin
  for r in select * from (values ${rows.join(',\n')}) as t(i, kind, ballots, eligible, expected) loop
    got := nm_private.resolve_vote(r.kind, r.ballots, r.eligible);
    if got <> r.expected then bad := bad + 1; raise warning 'skillnad %: % vs %', r.i, got, r.expected; end if;
  end loop;
  if bad > 0 then raise exception 'FAIL: % skillnader mellan SQL och TS', bad; end if;
  raise notice 'OK: resolve_vote ger samma resultat i SQL och TS (400 fall)';
end $$;`);
