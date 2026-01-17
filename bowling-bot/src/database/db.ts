import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(__dirname, '../../bowling.db');

let db: SqlJsDatabase;

// Initialize the database
export async function initDatabase(): Promise<void> {
  const SQL = await initSqlJs();
  
  // Load existing database or create new one
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // Initialize tables
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id TEXT NOT NULL,
      bowler_id TEXT,
      bowler_name TEXT NOT NULL,
      message_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ended_at DATETIME,
      final_score INTEGER,
      winner_id TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS guesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      guess INTEGER NOT NULL,
      guessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES sessions(id),
      UNIQUE(session_id, user_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_stats (
      user_id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      total_guesses INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      total_difference INTEGER DEFAULT 0
    )
  `);

  saveDatabase();
}

// Save database to disk
function saveDatabase(): void {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

// Session operations
export function createSession(channelId: string, bowlerId: string, bowlerName: string): number {
  db.run(
    `INSERT INTO sessions (channel_id, bowler_id, bowler_name, created_at) VALUES (?, ?, ?, datetime('now'))`,
    [channelId, bowlerId, bowlerName]
  );
  const result = db.exec(`SELECT last_insert_rowid() as id`);
  saveDatabase();
  return result[0].values[0][0] as number;
}

export function getActiveSession(channelId: string) {
  const result = db.exec(
    `SELECT id, channel_id, bowler_id, bowler_name, message_id, created_at 
     FROM sessions 
     WHERE channel_id = ? AND ended_at IS NULL 
     ORDER BY created_at DESC LIMIT 1`,
    [channelId]
  );
  
  if (result.length === 0 || result[0].values.length === 0) {
    return undefined;
  }

  const row = result[0].values[0];
  return {
    id: row[0] as number,
    channel_id: row[1] as string,
    bowler_id: row[2] as string | null,
    bowler_name: row[3] as string,
    message_id: row[4] as string | null,
    created_at: row[5] as string,
  };
}

export function updateSessionMessageId(sessionId: number, messageId: string): void {
  db.run(`UPDATE sessions SET message_id = ? WHERE id = ?`, [messageId, sessionId]);
  saveDatabase();
}

export function endSession(sessionId: number, finalScore: number, winnerId: string | null): void {
  db.run(
    `UPDATE sessions SET ended_at = datetime('now'), final_score = ?, winner_id = ? WHERE id = ?`,
    [finalScore, winnerId, sessionId]
  );
  saveDatabase();
}

// Guess operations
export function addGuess(sessionId: number, userId: string, username: string, guess: number): boolean {
  try {
    db.run(
      `INSERT INTO guesses (session_id, user_id, username, guess, guessed_at) VALUES (?, ?, ?, ?, datetime('now'))`,
      [sessionId, userId, username, guess]
    );
    saveDatabase();
    return true;
  } catch (err: any) {
    // UNIQUE constraint failed = user already guessed
    if (err.message && err.message.includes('UNIQUE constraint failed')) {
      return false;
    }
    throw err;
  }
}

export function getGuessesForSession(sessionId: number) {
  const result = db.exec(
    `SELECT id, session_id, user_id, username, guess, guessed_at 
     FROM guesses WHERE session_id = ? ORDER BY guessed_at ASC`,
    [sessionId]
  );

  if (result.length === 0) {
    return [];
  }

  return result[0].values.map(row => ({
    id: row[0] as number,
    session_id: row[1] as number,
    user_id: row[2] as string,
    username: row[3] as string,
    guess: row[4] as number,
    guessed_at: row[5] as string,
  }));
}

export function getGuessCount(sessionId: number): number {
  const result = db.exec(
    `SELECT COUNT(*) as count FROM guesses WHERE session_id = ?`,
    [sessionId]
  );
  return result[0].values[0][0] as number;
}

export function hasUserGuessed(sessionId: number, userId: string): boolean {
  const result = db.exec(
    `SELECT id FROM guesses WHERE session_id = ? AND user_id = ?`,
    [sessionId, userId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

export function getBowlerStats(bowlerId: string) {
  const result = db.exec(
    `SELECT 
      COUNT(*) as times_bowled,
      ROUND(AVG(final_score), 0) as avg_score,
      MAX(final_score) as high_score,
      MIN(final_score) as low_score
    FROM sessions 
    WHERE bowler_id = ? AND ended_at IS NOT NULL AND final_score > 0`,
    [bowlerId]
  );

  if (result.length === 0 || result[0].values.length === 0) {
    return undefined;
  }

  const row = result[0].values[0];
  const timesBowled = row[0] as number;
  
  if (timesBowled === 0) {
    return undefined;
  }

  return {
    times_bowled: timesBowled,
    avg_score: row[1] as number,
    high_score: row[2] as number,
    low_score: row[3] as number,
  };
}

// Stats operations
export function updateUserStats(userId: string, username: string, difference: number, won: boolean): void {
  // Check if user exists
  const existing = db.exec(`SELECT user_id FROM user_stats WHERE user_id = ?`, [userId]);
  
  if (existing.length === 0 || existing[0].values.length === 0) {
    // Insert new user
    db.run(
      `INSERT INTO user_stats (user_id, username, total_guesses, wins, total_difference) VALUES (?, ?, 1, ?, ?)`,
      [userId, username, won ? 1 : 0, difference]
    );
  } else {
    // Update existing user
    db.run(
      `UPDATE user_stats SET 
        username = ?,
        total_guesses = total_guesses + 1,
        wins = wins + ?,
        total_difference = total_difference + ?
       WHERE user_id = ?`,
      [username, won ? 1 : 0, difference, userId]
    );
  }
  saveDatabase();
}

export function getLeaderboard(limit: number = 10) {
  const result = db.exec(
    `SELECT 
      user_id,
      username,
      total_guesses,
      wins,
      total_difference,
      ROUND(CAST(total_difference AS FLOAT) / total_guesses, 1) as avg_difference,
      ROUND(CAST(wins AS FLOAT) / total_guesses * 100, 1) as win_rate
    FROM user_stats
    WHERE total_guesses > 0
    ORDER BY wins DESC, avg_difference ASC
    LIMIT ?`,
    [limit]
  );

  if (result.length === 0) {
    return [];
  }

  return result[0].values.map(row => ({
    user_id: row[0] as string,
    username: row[1] as string,
    total_guesses: row[2] as number,
    wins: row[3] as number,
    total_difference: row[4] as number,
    avg_difference: row[5] as number,
    win_rate: row[6] as number,
  }));
}

export function getUserStats(userId: string) {
  const result = db.exec(
    `SELECT 
      user_id,
      username,
      total_guesses,
      wins,
      total_difference,
      ROUND(CAST(total_difference AS FLOAT) / NULLIF(total_guesses, 0), 1) as avg_difference,
      ROUND(CAST(wins AS FLOAT) / NULLIF(total_guesses, 0) * 100, 1) as win_rate
    FROM user_stats
    WHERE user_id = ?`,
    [userId]
  );

  if (result.length === 0 || result[0].values.length === 0) {
    return undefined;
  }

  const row = result[0].values[0];
  return {
    user_id: row[0] as string,
    username: row[1] as string,
    total_guesses: row[2] as number,
    wins: row[3] as number,
    total_difference: row[4] as number,
    avg_difference: row[5] as number,
    win_rate: row[6] as number,
  };
}