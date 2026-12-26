# Contributing

Thanks for looking. Small, focused changes are the easiest to say yes to.

1. Get it running with the steps in the [README](README.md#run-it).
2. Make the change on a branch.
3. Before you open a pull request:

```bash
cd server && npm run typecheck && npm test
cd client && npm run lint && npm run build
```

## Things to keep true

- **No ball may be lost.** In `hub.ts`, nothing may `await` between reading the missed balls and adding the socket to the room.
- **The AI never counts.** The server works out every figure. If you add an AI feature, check its words with `ai/validate.ts` before anybody sees them.
- **It works without extras.** No Redis, no AI key and a database that has gone away must each leave a match that still plays.
- **Words are for people.** Write for somebody who has never seen cricket. Say "guess", not "prediction bucket".

## Look and feel

The rules are at the top of `client/src/app/globals.css`: painted wall signs and a black tin scoreboard. Shrikhand is for shouting, Anek Latin for everything else.

## Commits

`feat:`, `fix:`, `docs:`, `test:` or `build:`, then what changed for the person using it.
