-- ============================================================
-- Ritual — database schema (SQLite)
-- The app server (server.js) runs this file on start.
-- Data file: ritual-app/data/ritual.sqlite
--
-- Every row belongs to a user. The server only reads and changes
-- rows where user_id is the signed-in user's id.
-- ============================================================

-- Accounts. "salt" and "proof_hash" protect the password.
-- The browser sends SHA-256(salt:password); the server hashes it
-- again with Argon2id. The plain password is never stored.
create table if not exists users (
  id integer primary key autoincrement,
  username text not null unique collate nocase
    check (length(username) between 3 and 20),
  salt text not null check (length(salt) between 16 and 64),
  proof_hash text not null,
  created_at text not null
);

-- Sign-in sessions. Only a SHA-256 hash of each token is stored.
create table if not exists sessions (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  created_at text not null,
  expires_at text not null
);
create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_expires_idx on sessions (expires_at);

-- One row per account: profile, settings, game progress, coach data.
create table if not exists profiles (
  user_id integer primary key references users(id) on delete cascade,
  username text not null,
  name text not null default 'Friend' check (length(name) between 1 and 40),
  settings text not null default '{}' check (json_valid(settings)),
  profile text not null default '{}' check (json_valid(profile)),
  game text not null default '{}' check (json_valid(game)),
  automations text not null default '[]' check (json_valid(automations)),
  alarms text not null default '[]' check (json_valid(alarms)),
  extras text not null default '{}' check (json_valid(extras)),
  created_at text not null,
  updated_at text not null
);

-- Habits: one row per habit.
create table if not exists habits (
  user_id integer not null references users(id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  name text not null check (length(name) between 1 and 40),
  emoji text not null default '✨' check (length(emoji) between 1 and 8),
  color text not null default '#3b9ab8'
    check (length(color) = 7 and substr(color, 1, 1) = '#'),
  target integer not null default 7 check (target between 1 and 7),
  created_on text not null check (length(created_on) = 10),
  sort_order integer not null default 0,
  updated_at text not null,
  primary key (user_id, id)
);
create index if not exists habits_user_order_idx on habits (user_id, sort_order);

-- Check-ins: one row per habit per day.
-- Deleting a habit deletes its check-ins automatically.
create table if not exists checkins (
  user_id integer not null,
  habit_id text not null,
  date text not null check (length(date) = 10),
  created_at text not null,
  primary key (user_id, habit_id, date),
  foreign key (user_id, habit_id) references habits(user_id, id) on delete cascade
);
create index if not exists checkins_user_date_idx on checkins (user_id, date);
