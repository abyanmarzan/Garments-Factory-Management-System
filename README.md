# Smart Garments Factory Management System

**Project Title:** A Smart Garments Factory Management System with Automated Problem Detection, Decision Support, and Solution Optimization

## Team & Feature Modules
1. **Production & Inventory Management** — *Siful Islam Marzan (2120675)*
2. **Quality Control & Workforce Management** — *Siful Islam Marzan (2120675)*
3. **Machine Maintenance & Order Delivery Management** — *Md. Eftekhar Alam Khan Fardin (2220829)*
4. **Cost, Supplier & Safety Management** — *Md. Eftekhar Alam Khan Fardin (2220829)*
5. **Centralized Problem Reporting & Intelligent Decision Support** — *Fuad Naheean (1910591)*
6. **What-If Analysis & Performance Benchmarking** — *Fuad Naheean (1910591)*

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js, Express 5, built-in `node:sqlite` (`factory.db`)

## Running Locally
```bash
# Development mode (API on :3001 + Vite UI on :5173)
npm run dev

# Or Production mode (builds UI into dist/ and serves everything on :3001)
npm run build
npm start
```

## Deploying to Vercel
This repository includes `vercel.json` and `api/index.js` configured for Vercel:
1. Import `abyanmarzan/Garments-Factory-Management-System` in Vercel.
2. Keep the default Framework Preset (`Vite`) — `vercel.json` runs `npm run build`, serves `dist/`, and routes `/api/*` to the Express serverless function (`api/index.js`) on Node 24.x.
3. Note: On Vercel serverless containers, SQLite runs in `/tmp/factory.db` (ephemeral across cold starts). For permanent cloud persistence across cold starts, swap `server/db.js` to a managed database (e.g., Turso or Neon Postgres).

