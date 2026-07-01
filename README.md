# 🏀 Court Crew — Basketball Game Manager

Phase 1 MVP: Player registration, game creation, attendance, payments, stats.

---

## Setup (5 minutes)

### 1. Create Supabase Account

Go to https://supabase.com → Sign up (GitHub login works) → **New Project**

- Name: `court-crew`
- Password: generate one and save it
- Region: **Southeast Asia** (Singapore)
- Wait ~2 min for project creation

### 2. Run Database Schema

1. In Supabase dashboard → **SQL Editor** (left sidebar)
2. Click **New Query**
3. Copy-paste **all** of `schema.sql` from this folder
4. Click **Run** (Ctrl+Enter)
5. You should see "Success. No rows returned"

### 3. Get API Keys

1. In Supabase dashboard → **Project Settings** → **API** (left sidebar)
2. Copy:
   - **Project URL** (e.g. `https://abc123.supabase.co`)
   - **anon public key** (starts with `eyJ...`)
3. Open `app.js` in this folder
4. Replace:
   ```js
   const SUPABASE_URL = 'https://abc123.supabase.co';   // paste URL here
   const SUPABASE_KEY = 'eyJ...';                       // paste anon key here
   ```

### 4. Open the App

Open `index.html` in your browser. That's it.

---

## Features (Phase 1)

| Feature | Status |
|---------|--------|
| Register players (name, phone, jersey, position) | ✅ |
| Create game (date, time, location, court URL) | ✅ |
| One-click Join / Leave | ✅ |
| Add guest players (friends without account) | ✅ |
| Payment tracking (paid/pending) | ✅ |
| Court booking button → Courtsite | ✅ |
| Score entry per game | ✅ |
| Season stats table | ✅ |

---

## File Structure

```
basketball/
├── index.html    # Main app (SPA)
├── style.css     # Styles (dark sport theme)
├── app.js        # App logic + Supabase integration
├── schema.sql    # Database tables (run in Supabase SQL Editor)
└── README.md     # This file
```

---

## Tech

- **Frontend**: Vanilla HTML/CSS/JS — no frameworks
- **Backend**: Supabase (PostgreSQL + Auto API)
- **Deploy**: GitHub Pages (static) + Supabase (database)
- **Cost**: Free (Supabase free tier: 500MB DB, 50K monthly users)

---

## Phase 2 (Planned)

- Video upload + manual goal marking
- Auto-clip: extract 15s around marked timestamps
- Player highlight reels
