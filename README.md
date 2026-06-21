# Digital Wallet & AI Financial Co-Pilot

An enterprise-grade fintech application designed to securely manage account balances using atomic operations while offering proactive, AI-driven financial coaching directly at checkout.

## Overview

This project splits its core responsibilities into two distinct layers:
* **The High-Speed Transaction Ledger:** Built on Valkey, this layer handles all balance adjustments in high-speed memory using atomic locks. This ensures that concurrent payment requests processed in the exact same millisecond can never trigger a double-spend exploit or force an unauthorized negative balance.
* **The Risk & Coaching Intelligence Layer:** Powered by Breeth AI, this layer intercepts transactions mid-flight. It cleans up raw payment gateway strings, detects creeping subscription costs, prevents fraudulent anomalies, and offers behavioral spending trade-offs before the user confirms a payment.

## Core Features

* **Atomic Locking:** Uses Valkey Lua scripts to mathematically prevent double-spending race conditions.
* **In-Memory Speed:** Updates user balances in sub-milliseconds to eliminate UI freezing during spikes.
* **Async Settlement:** Safely writes volatile in-memory transactions down to a permanent PostgreSQL database.
* **Merchant Cleansing:** Breeth AI turns messy bank strings (`TST*UBER RIDE INT`) into clean brand names (`Uber`).
* **Intent Tagging:** Automatically categorizes purchases by sector (`Dining`) and necessity (`Essential` vs. `Discretionary`).
* **The Subscription Snitch:** Spots forgotten free trials, ghost subscriptions, and quiet month-over-month price hikes.
* **Pre-Spend Interception:** Shows the user the exact budget impact of a transfer before they click confirm.
* **Behavioral Bartering:** The AI offers concrete trades, such as cooking at home tonight to protect a planned weekend entertainment budget.
* **Velocity Tracking:** Alerts the user if their spending speed burns through a budget cap prematurely.
* **Shared Guardrails:** Atomically locks joint accounts so partners cannot simultaneously overspend the same remaining balance.
* **Live Risk Scoring:** Grades every attempted transaction from `0.0` (Safe) to `1.0` (Fraud).
* **Step-Up MFA:** Keeps normal transfers frictionless, demanding two-factor authentication only when an action behaves anomalously.
* **The Kill-Switch:** Instantly drops and hard-blocks any transaction returning an AI risk score over `0.85`.
* **Optimistic Rendering:** The React UI updates instantly while the backend settles the complex math in the background.
* **Humanized Errors:** Translates raw backend system codes into polite, actionable user instructions.

## Tech Stack

* **Frontend:** React.js (Vite), Tailwind CSS, Axios, React Query
* **Backend:** Node.js, Express.js (ES Modules enabled)
* **In-Memory Store:** Valkey, accessed via the `iovalkey` Node client
* **Database:** PostgreSQL managed via Prisma ORM
* **Intelligence Layer:** Breeth AI REST API
* **Containerization:** Docker for local Valkey and PostgreSQL instances

## Project Structure

```text
digital-wallet-monorepo/
│
├── frontend/                 # React.js UI application
│   ├── src/
│   │   ├── components/       # Action panels, budget sliders, simulation logs
│   │   ├── views/            # DashboardView, TransferView, BudgetView, SimulatorView
│   │   └── App.jsx
│   └── package.json
│
└── backend/                  # Express.js API services
    ├── prisma/
    │   └── schema.prisma     # PostgreSQL schemas (User, Wallet, Transaction, Budget)
    ├── src/
    │   ├── routes/           # /transfer, /spend, /dashboard, /concurrency-test
    │   ├── scripts/          # atomic_transfer.lua
    │   └── services/         # valkeyLedger.js, breethService.js
    └── package.json
