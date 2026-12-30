# Casting Vote

**Claude, ChatGPT, Grok and Muse work as one team, and vote on who gets each part of the job.**

You describe a job. The AIs split it into parts, vote on who is best suited for each one, do the work, ask each other questions, review each other and hand you a single result. It runs on the subscriptions you already have, not on pay-as-you-go API keys.

It is one file, with nothing to install besides Node.js and the AI tools themselves.

## How it works

1. **Plan.** Claude splits the job into 2-6 parts. Each part gets a category (research, analysis, writing, creativity, code, numbers, organization) and a list of the earlier parts it depends on. If Claude is not on the team, the first available automatic AI does this.
2. **Vote.** Every automatic AI scores the whole team from 0 to 10 on each part. Its vote for itself does not count.
3. **Assignment.** Votes are combined with the *track record*, the average rating each AI earned on past jobs of the same category. The highest score wins. On a tie, the AI with fewer parts wins.
4. **Work.** Independent parts run at the same time. The others wait and receive the results they depend on. Each automatic AI may ask a teammate one question. If an AI fails, the part goes to the next in the ranking.
5. **Review.** The best-ranked automatic AI among the others scores the work. Below 8, if there are corrections, the work goes back to its author. If the author cannot correct it, or is in copy-and-paste mode, the reviewer applies the corrections.
6. **Result.** Claude combines the parts and weighs any reviewer notes that were not applied. The result appears on the page and is saved in a `Casting Vote` folder in your home folder.

```mermaid
flowchart LR
  A[Your job] --> B[Claude makes a plan]
  B --> C[The team votes]
  C --> D[The best AI does each part]
  D --> E[Another AI reviews it]
  E -->|below 8| D
  E --> F[Claude combines everything]
  F --> G[One result]
```

A part is corrected at most once, so a job cannot loop forever.

### Track record

The track record is updated by every review and by your "Good" and "Poor" buttons, which count three times as much. In the final score, the average vote weighs as much as three reviews, and the track record weighs up to nine. The more you use it, the more the assignments depend on results rather than opinions.

### Incomplete replies

Sometimes an AI replies "I will check the sources now" instead of delivering. To catch this, finished work must sit between two markers, `<<<BEGIN>>>` and `<<<END>>>`. If they are missing, the program asks once more. A correction less than half as long as the original counts as failed. If both the author and the reviewer fail, the first version is kept.

## How it connects to each AI

| AI | Tool | How it takes part |
|---|---|---|
| Claude | [Claude Code](https://code.claude.com/docs) (`claude -p`) | Automatic |
| ChatGPT | [Codex CLI](https://developers.openai.com/codex/cli/) (`codex exec`) | Automatic |
| Grok | [Grok Build](https://x.ai/cli) (`grok --prompt-file`) | Automatic |
| Muse | Muse app | Copy and paste |

The program starts the official command-line tools, which use the sign-in already on your computer. It never reads or stores passwords or tokens.

For Muse, it prepares the text to paste into the app and waits for you to bring the reply back. Any AI whose tool is not installed works the same way.

## Install

You need [Node.js](https://nodejs.org) on macOS or Linux. The program was first used on macOS with Node 26. It has not been tested on Windows.

1. Install the tools for the AIs you want and sign in with your subscription:
   - Claude: run `claude` and follow the sign-in
   - ChatGPT: `codex login`
   - Grok: `grok login --oauth`
2. Download `casting-vote.mjs`.
3. Start it from a terminal:

   ```sh
   node casting-vote.mjs
   ```

4. Use the page at `http://127.0.0.1:4848`. On macOS it opens by itself.

Keep the terminal open while you work, and press `Ctrl+C` to quit. To use another port: `PORT=5000 node casting-vote.mjs`.

## Settings

- **Role of each AI:** automatic, copy and paste, or not on the team. You need at least two AIs, one of them automatic.
- **Maximum requests per job:** 60 by default. The job stops when it gets there.
- **Reset track record:** clears all past ratings.

## Usage limits

Each job sends many requests, so it uses up your plan limits faster than a chat. In early runs, a two-part job with two AIs took 8 requests and a three-part job with three AIs took 13.

Before starting the tools, the program removes `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY` and similar keys from their environment, so a job does not end up on pay-as-you-go billing by mistake.

## Security and privacy

- The page can only be reached from your own computer (`127.0.0.1`), and requests need a random code created at every start.
- The tools run in an empty temporary folder. Claude only gets web search and web reading. Grok only gets web search, X search and web reading. Codex starts in read-only mode: it cannot change your files, but it **may be able to read them**.
- Grok also starts any MCP servers you have configured for it, but the commands it needs to call them are removed.
- Your job and the intermediate results are sent to the providers of every AI on the team. Do not include anything you would not share with all of them.
- Results stay on your computer. The track record and settings stay in your browser.

## Limits

- It produces text. It does not create other files, publish anything or act in your apps.
- AIs can be wrong even after a review. Check facts, prices and sources.
- Votes are the AIs' opinions, not an objective measure. With only two AIs, each one's score depends on the other's vote.
- These tools change often, and an update may require changes here.

## Development

- `src/server.mjs` starts the tools and serves the page.
- `src/page.html` holds the interface and the team's rules.
- `node build.mjs` combines them into `casting-vote.mjs`.

## Notes

This is an independent project, not affiliated with Anthropic, OpenAI, xAI or Meta. You use your own accounts and are responsible for following each service's terms. For automation with `codex exec`, OpenAI [recommends API keys](https://learn.chatgpt.com/docs/non-interactive-mode).

[MIT License](LICENSE)
