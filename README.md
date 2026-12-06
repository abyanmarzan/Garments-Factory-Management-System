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
- **Backend:** Node.js, Express 5, PostgreSQL (`pg`) connected to Supabase

## Running Locally
1. Copy `.env.example` to `.env` and set `DATABASE_URL` to your Supabase/PostgreSQL connection string.
2. Start the app:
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
2. Add the `DATABASE_URL` environment variable in Vercel (using your Supabase Transaction Pooler URI).
3. Keep the default Framework Preset (`Vite`) — `vercel.json` runs `npm run build`, serves `dist/`, and routes `/api/*` to the Express serverless function (`api/index.js`).


