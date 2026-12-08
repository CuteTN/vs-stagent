# 🔰 Picking a model + effort for a step

Summary of Anthropic's own guidance (Claude API docs, model + effort sections, read 2026-12-02). Use it when you give a
🤖 agent step or a 🔍 check step its model and effort. Prices are per million tokens, input / output.

## Models (always the latest of each)

| Model | Price | Use it for |
|---|---|---|
| **Haiku** | $0.10 / $0.50 | Reading-heavy, simple, high-volume work: find files, extract, list, classify, summarise a log, a plain yes/no check against clear rules. Anthropic suggests it for cheap worker agents. |
| **Sonnet** | $2 / $10 | Everyday coding and agent work that needs some judgment: write or edit code with clear specs, a review against a checklist, a worker that must decide things. Anthropic's pick for "a worker that needs more judgment". |
| **Opus** | $4 / $20 | The default for hard or open work: design, debugging an unknown cause, a change across many files, anything where a wrong answer costs a lot. |
| **Fable** | $8 / $40 | Only the most demanding, long, many-step reasoning. Rarely worth it for one step; never suggest it unless the user asks. |

## Effort (how hard the model thinks)

`low` · `medium` · `high` · `xhigh` · `max`

- **low**: subagents and simple tasks (Anthropic's own advice). Fewer tool calls, shorter answers.
- **medium**: the cost-saving step down where quality still holds.
- **high**: the minimum for work that needs real thinking; often the sweet spot between quality and tokens.
- **xhigh**: coding and long agent work (Claude Code's default).
- **max**: only when being right matters far more than cost.

## Rules of thumb Anthropic gives

- Before choosing a cheaper model, consider **the stronger model at a lower effort**: it often matches or beats a weaker model at high effort, and one model keeps one prompt cache.
- Judge cost **per finished step**, not per request: a cheap model that needs retries or a redo isn't cheaper.
- Coding and long agent work gain a lot from higher effort; chat, sorting and lookups don't.
- A 🔍 check that compares against clear right answers is usually fine on Haiku or Sonnet at low/medium effort; a check that must judge quality needs Sonnet or Opus.
