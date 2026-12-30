# Fluency Studio docs

Start with the [project README](../README.md) for setup. These pages explain how
the app is built and why.

| Page | Read it to learn |
| --- | --- |
| [Architecture](architecture.md) | The four code layers and the rules that keep them apart, Local Demo Mode, the Content-Security-Policy, and the daily AI limit. |
| [Request flows](flows.md) | What happens, step by step, when a learner opens a page, asks the AI, reviews a card online or offline, captures a word, finishes a lesson quiz, practices speaking, imports a lesson, or gets a reminder, and how study time is counted. |
| [Database](database.md) | How schema changes are made and shipped with migrations. |
| [Browser tests](../README.md#browser-tests) | What the Playwright tests cover and how to run them (`e2e/`). |
| [Decisions (ADRs)](adr/README.md) | Why the main technical choices were made, and what each one costs. |

Diagrams are written in [Mermaid](https://mermaid.js.org/), so GitHub draws them
and they change in the same pull request as the code they describe.
