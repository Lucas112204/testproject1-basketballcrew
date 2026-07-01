-- ============================================================================
-- 🏀 Court Crew v2 — Database Schema (Supabase PostgreSQL)
-- ============================================================================
-- Run this in Supabase SQL Editor:
--   1. Go to https://app.supabase.com → your project → SQL Editor
--   2. Paste this entire file and run
--   3. Then enable Auth: Authentication → Settings → Enable Email/Password
-- ============================================================================

-- ~~~~~~~~~~~~~~~ DROP OLD TABLES (v1) ~~~~~~~~~~~~~~~
DROP TABLE IF EXISTS scores CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS registrations CASCADE;
DROP TABLE IF EXISTS games CASCADE;
DROP TABLE IF EXISTS players CASCADE;

-- ============================================================================
-- 1. Profiles (extends auth.users — created automatically on signup)
-- ============================================================================
CREATE TABLE profiles (
    id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    phone           TEXT,
    height_cm       INTEGER,
    jersey_num      INTEGER,
    position        TEXT DEFAULT 'Any',
    avatar_url      TEXT,
    payment_qr_url  TEXT,
    role            TEXT DEFAULT 'player' CHECK (role IN ('player', 'admin')),
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, name)
    VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)));
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. Venues
-- ============================================================================
CREATE TABLE venues (
    id           BIGSERIAL PRIMARY KEY,
    name         TEXT NOT NULL,
    address      TEXT,
    booking_url  TEXT,
    is_active    BOOLEAN DEFAULT TRUE,
    created_at   TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO venues (name, address, booking_url) VALUES
(
    'Sportizza — Home of Sports Setapak',
    'Setapak, Kuala Lumpur',
    'https://www.courtsite.my/centre/Sportizza%20-%20Home%20of%20Sports%20Setapak/cl817j1ol03w108bmpibqyx7k'
),
(
    'Arena Sukan Kuala Lumpur',
    'Kuala Lumpur',
    'https://book.afa-sports.com/scheduler'
);

-- ============================================================================
-- 3. Games
-- ============================================================================
CREATE TABLE games (
    id               BIGSERIAL PRIMARY KEY,
    title            TEXT DEFAULT 'Weekly Run',
    venue_id         BIGINT REFERENCES venues(id) ON DELETE SET NULL,
    game_date        DATE NOT NULL,
    game_time        TIME DEFAULT '20:00',
    organizer_id     UUID NOT NULL REFERENCES profiles(id),
    payer_id         UUID REFERENCES profiles(id),
    total_court_fee  DECIMAL(10,2) DEFAULT 0 CHECK (total_court_fee >= 0),
    cost_per_player  DECIMAL(10,2) DEFAULT 0 CHECK (cost_per_player >= 0),
    status           TEXT DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed', 'cancelled')),
    cancelled_at     TIMESTAMPTZ,
    cancelled_by     UUID REFERENCES profiles(id),
    created_at       TIMESTAMPTZ DEFAULT NOW(),
    updated_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_games_status ON games(status);
CREATE INDEX idx_games_date ON games(game_date);
CREATE INDEX idx_games_organizer ON games(organizer_id);
CREATE INDEX idx_games_venue ON games(venue_id);

-- ============================================================================
-- 4. Registrations
-- ============================================================================
CREATE TABLE registrations (
    id           BIGSERIAL PRIMARY KEY,
    game_id      BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id      UUID REFERENCES profiles(id),
    is_guest     BOOLEAN DEFAULT FALSE,
    guest_name   TEXT,
    status       TEXT DEFAULT 'in' CHECK (status IN ('in', 'out')),
    points       INTEGER DEFAULT 0,
    assists      INTEGER DEFAULT 0,
    rebounds     INTEGER DEFAULT 0,
    created_at   TIMESTAMPTZ DEFAULT NOW(),
    updated_at   TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT one_reg_per_user UNIQUE (game_id, user_id)
);

CREATE INDEX idx_registrations_game ON registrations(game_id);
CREATE INDEX idx_registrations_user ON registrations(user_id);

-- ============================================================================
-- 5. Payments
-- ============================================================================
CREATE TABLE payments (
    id              BIGSERIAL PRIMARY KEY,
    game_id         BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES profiles(id),
    amount          DECIMAL(10,2) NOT NULL CHECK (amount >= 0),
    is_paid         BOOLEAN DEFAULT FALSE,
    paid_at         TIMESTAMPTZ,
    confirmed_by    UUID REFERENCES profiles(id),
    confirmed_at    TIMESTAMPTZ,
    note            TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(game_id, user_id)
);

CREATE INDEX idx_payments_game ON payments(game_id);
CREATE INDEX idx_payments_user ON payments(user_id);

-- ============================================================================
-- 6. Scores
-- ============================================================================
CREATE TABLE scores (
    id           BIGSERIAL PRIMARY KEY,
    game_id      BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES profiles(id),
    points       INTEGER DEFAULT 0,
    assists      INTEGER DEFAULT 0,
    rebounds     INTEGER DEFAULT 0,
    created_at   TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(game_id, user_id)
);

CREATE INDEX idx_scores_game ON scores(game_id);
CREATE INDEX idx_scores_user ON scores(user_id);

-- ============================================================================
-- RLS Policies (Row Level Security)
-- ============================================================================

-- ~~~~~~~~~~~~~~~ profiles ~~~~~~~~~~~~~~~
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view profiles" ON profiles FOR SELECT USING (true);

CREATE POLICY "User can update own profile" ON profiles
    FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Admin can update any profile" ON profiles
    FOR UPDATE USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

CREATE POLICY "Admin can delete profiles" ON profiles
    FOR DELETE USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

-- ~~~~~~~~~~~~~~~ venues ~~~~~~~~~~~~~~~
ALTER TABLE venues ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view venues" ON venues FOR SELECT USING (true);

CREATE POLICY "Admin can manage venues" ON venues
    FOR ALL USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

-- ~~~~~~~~~~~~~~~ games ~~~~~~~~~~~~~~~
ALTER TABLE games ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view games" ON games FOR SELECT USING (true);

CREATE POLICY "Authenticated users can create games" ON games
    FOR INSERT WITH CHECK (auth.uid() = organizer_id);

CREATE POLICY "Organizer can update own games" ON games
    FOR UPDATE USING (auth.uid() = organizer_id);

CREATE POLICY "Organizer can delete own games" ON games
    FOR DELETE USING (auth.uid() = organizer_id);

CREATE POLICY "Admin can manage any game" ON games
    FOR ALL USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

-- ~~~~~~~~~~~~~~~ registrations ~~~~~~~~~~~~~~~
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view registrations" ON registrations FOR SELECT USING (true);

CREATE POLICY "User can register for game" ON registrations
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "User can update own registration" ON registrations
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Admin can manage registrations" ON registrations
    FOR ALL USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

-- ~~~~~~~~~~~~~~~ payments ~~~~~~~~~~~~~~~
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view payments" ON payments FOR SELECT USING (true);

CREATE POLICY "User can mark own payment" ON payments
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Payer can confirm payment" ON payments
    FOR UPDATE USING (
        auth.uid() IN (SELECT payer_id FROM games WHERE id = payments.game_id)
    );

CREATE POLICY "Admin can manage payments" ON payments
    FOR ALL USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

-- ~~~~~~~~~~~~~~~ scores ~~~~~~~~~~~~~~~
ALTER TABLE scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view scores" ON scores FOR SELECT USING (true);

CREATE POLICY "Organizer can manage scores" ON scores
    FOR ALL USING (
        auth.uid() IN (SELECT organizer_id FROM games WHERE id = game_id)
    );

CREATE POLICY "Admin can manage scores" ON scores
    FOR ALL USING (EXISTS (
        SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    ));

-- ============================================================================
-- DONE! Next steps:
--   1. Go to Authentication → Settings → Enable Email/Password sign-up
--   2. (Optional) Enable "Confirm email" for OTP verification
--   3. Create Storage buckets: "avatars" and "payment-qr" (public read)
--   4. To make yourself admin:
--      UPDATE profiles SET role = 'admin' WHERE id = '<your-user-uuid>';
-- ============================================================================
