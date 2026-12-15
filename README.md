# FUTFuture

[![CI](https://github.com/Casarimdev/futfuture/actions/workflows/ci.yml/badge.svg)](https://github.com/Casarimdev/futfuture/actions/workflows/ci.yml)

**A management platform for youth sports schools.** Classes, students, monthly fees with Pix, attendance and messages to parents, in one app for the owner, the coach and the parent.

> Product promise: **a school receives its first monthly fee on the same day it starts using FUTFuture.**

🔗 **Live demo:** https://futfuture-demo.onrender.com/ (free tier: the first load can take about a minute while the server wakes up)

![FUTFuture landing page: attendance in seconds and Pix payments](docs/screenshots/landing-hero.png)

<table>
  <tr>
    <td><img src="docs/screenshots/landing-features.png" alt="Features: school panel, spreadsheet import, attendance streaks and drop-out alerts"></td>
    <td><img src="docs/screenshots/landing-roles.png" alt="Each role sees only what it needs: owner, coach and parent"></td>
  </tr>
</table>

![Privacy and offline attendance](docs/screenshots/landing-trust.png)

---

## The problem

Most youth football schools in Brazil run on WhatsApp, notebooks and spreadsheets. Owners spend hours chasing late payments, parents forget to pay, and kids who stop showing up turn into lost revenue before anyone notices.

The product was shaped by interviews with school owners and coaches (see [`docs/entrevistas.md`](docs/entrevistas.md)) and a competitor analysis (see [`docs/produto.md`](docs/produto.md)).

## Who it's for

| User | What they do |
| --- | --- |
| **Owner / admin** | Set up classes and students, configure fees, follow payments, send announcements |
| **Coach** | Take attendance in seconds on the side of the pitch |
| **Parent (guardian)** | Pay and follow their child through a link, without installing anything |

## Features

- **Students and classes**, including **bulk import** from a spreadsheet or a pasted WhatsApp list, with row-by-row validation
- **Monthly fees and invoices**: per-student plans with discounts, monthly invoice generation and overdue tracking by scheduled jobs
- **Finance dashboard**: filters by status and class, manual payment registration and full data export
- **Payments**: provider interface with a fake provider and **idempotent, signature-validated webhooks** (real Pix sandbox next)
- **Payment reminders**: a reminder schedule in each school's time zone, with a panel showing which messages didn't reach the parent
- **Fast attendance** with an **offline queue**: works with bad connection and syncs when the internet comes back, without duplicates
- **Attendance streaks** (Duolingo-style) and a "missing from training" panel to catch students about to drop out
- **Announcements** to classes or the whole school
- **Parent page** with the school's own colors and logo, and LGPD consent
- **Team roles**: invite coaches and admins with different permissions
- Public **landing page**

## Tech stack

| Layer | Technology |
| --- | --- |
| Monorepo | pnpm workspaces |
| App (Android, iOS and web) | Expo, React Native, Expo Router, strict TypeScript |
| API | Node.js, Fastify, TypeScript |
| Shared rules and validation | Zod and pure functions in `packages/shared` |
| Database, auth and storage | Supabase: PostgreSQL with Row Level Security, Auth, Storage |
| Migrations | Versioned SQL in `supabase/migrations` |
| Tests | Vitest (API and shared), jest-expo + React Testing Library (app), database isolation tests |
| CI/CD | GitHub Actions (lint, typecheck, tests), demo deployed on Render |

## Architecture highlights

```
apps/
  app/        # Expo app: owner, coach and parent screens
  api/        # Fastify API: business rules, payments, webhooks, scheduled jobs
packages/
  shared/     # Zod schemas, types and pure business rules (fees, streaks, import parser...)
supabase/
  migrations/ # versioned SQL
  tests/      # tenant isolation (RLS) tests
docs/         # product, architecture, design system, task log
```

- **Multi-tenant isolation in the database.** Every school table has a `school_id` and a PostgreSQL Row Level Security policy. Every new table ships with a test that tries to read and write another school's data, and that test must fail.
- **User requests run with the user's token.** The admin (service role) key is allowed only in system code (webhooks, jobs, the parent page) and in RLS tests. A custom lint script fails the build if it shows up anywhere else.
- **Money is always integer cents** (`amount_cents`), never floats.
- **Idempotent by design**: payment webhooks, notification sending and attendance sync can run twice without double-charging or duplicating data.
- **Pure business rules** (due dates, discounts, streaks, spreadsheet parsing) live in `packages/shared`, with unit tests and no database dependency.
- **Privacy for minors**: minimal data collection, and no CPF, phone or medical data in logs.

More in [`docs/arquitetura.md`](docs/arquitetura.md).

## Engineering practices

- **120+ test files** across the API, the app, shared rules and database isolation
- CI on every pull request: lint, typecheck and tests
- One task per branch and pull request, each with a written "done when" criteria ([`docs/fase-1-tarefas.md`](docs/fase-1-tarefas.md))
- Payment and permission code is reviewed line by line
- Built with an AI coding assistant (Claude Code) guided by project rules in [`CLAUDE.md`](CLAUDE.md), with every change reviewed and tested

## Roadmap

- [x] Classes, students and bulk import
- [x] Fees, invoices, finance dashboard and export
- [x] Attendance with offline support, streaks and drop-out alerts
- [x] Reminders, announcements and parent page
- [x] Team roles and landing page
- [ ] Real Pix provider (sandbox), then **Pix Automático** (recurring Pix)
- [ ] 3-step onboarding and end-to-end tests (Playwright)
- [ ] Weekly class calendar and coach ↔ class assignment
- [ ] Production deploy and first pilot schools in the Vale do Paraíba region

## Getting started

1. Follow [`docs/setup-windows.md`](docs/setup-windows.md) to install the tools.
2. Copy `.env.example` to `.env` and fill it in with the keys of your development Supabase project.
3. Run:

```bash
pnpm install
pnpm supabase login
pnpm supabase link --project-ref <dev-project-id>
pnpm db:migrate
pnpm dev
```

The API runs on `http://localhost:3333` (try `/health`) and the web app on `http://localhost:8081`.

Useful commands: `pnpm test`, `pnpm lint`, `pnpm typecheck`. The full list is in [`CLAUDE.md`](CLAUDE.md).

## Documentation (in Portuguese)

| File | Content |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Project rules for Claude Code and for anyone coding here |
| [`docs/produto.md`](docs/produto.md) | What we're building, for whom and why |
| [`docs/arquitetura.md`](docs/arquitetura.md) | Structure, data model, tenant isolation, payments |
| [`docs/entrevistas.md`](docs/entrevistas.md) | Validation interviews with schools |
| [`docs/design-direcao-a.md`](docs/design-direcao-a.md) | Chosen visual direction (A · Placar) |
| [`docs/design-system.md`](docs/design-system.md) | Colors, fonts, components and product voice |
| [`design/tokens.json`](design/tokens.json) | Design system values (source of truth for the theme) |
| [`docs/fase-1-tarefas.md`](docs/fase-1-tarefas.md) | Phase 1 tasks, in order, with "done when" criteria |
| [`docs/setup-windows.md`](docs/setup-windows.md) | How to set up a Windows machine |
| [`docs/demo-render.md`](docs/demo-render.md) | Demo environment on Render |

## Author

Built by **Lucas Casarim**, software engineer (ex-Uber). [LinkedIn](https://www.linkedin.com/in/lucas-casarim-1b2886261) · [GitHub](https://github.com/Casarimdev)
