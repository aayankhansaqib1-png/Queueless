# QueueLess

Intelligent Queue Management System with four real-time views: **Lobby Board**, **Self-Service Kiosk**, **Counter Console**, and **Admin & Analytics**.

## Run Locally

```bash
npm install
npm run dev
```

The dev server starts on `http://localhost:3000`.

## Build & Preview

```bash
npm run build
npm run preview
```

`npm run build` outputs the production bundle to `dist/`. Type-checking can be run with `npm run lint` (`tsc --noEmit`).

## Persistence & Backend Notes

QueueLess uses a preview-safe transport adapter (`src/services/queueClient.ts`) that supports both Express API storage and static browser deployment:

- **Local Express server (`npm run dev` / `npm start`):** Exposes `/api/*` REST endpoints via `server.ts` and persists state locally to `.queueless-data.json` (no external database required).
- **Static / Vercel deployment (`npm run build`):** When `/api/health` is not backed by a running Express server, QueueLess automatically falls back to browser `localStorage` (`queueless_v2`) with real-time cross-tab sync via `BroadcastChannel` (and safely migrates legacy `queueless_state_v1` data).

`vercel.json` configures SPA fallback rewrites to `/index.html` while excluding `/api/*` routes.
