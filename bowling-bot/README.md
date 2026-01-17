# 🎳 Bowling Prediction Bot

A Discord bot that lets your server predict bowling scores and tracks who's the best guesser!

## Features

- **Start Predictions**: Admins or users with the "Bowler" role can start a prediction session
- **Easy Guessing**: Users click a button and type their predicted score in a modal
- **Photo Proof**: Bowler can attach a photo when ending the session
- **Winner Calculation**: Closest guess wins (first guess wins ties)
- **Persistent Stats**: Track wins, accuracy, and leaderboard rankings with SQLite

## Setup

### 1. Create a Discord Application

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Click "New Application" and give it a name
3. Go to the **Bot** section and click "Add Bot"
4. Under "Privileged Gateway Intents", you don't need any special intents for this bot
5. Click "Reset Token" and copy your bot token

### 2. Get Your IDs

- **Client ID**: Found in the "General Information" section of your application
- **Guild ID**: Right-click your Discord server name → "Copy Server ID" (enable Developer Mode in Discord settings if you don't see this)

### 3. Configure the Bot

```bash
cp .env.example .env
```

Edit `.env` with your values:
```
DISCORD_TOKEN=your_bot_token_here
CLIENT_ID=your_application_client_id_here
GUILD_ID=your_server_id_here
```

### 4. Install Dependencies

```bash
npm install
```

### 5. Register Slash Commands

```bash
npm run register
```

### 6. Invite the Bot to Your Server

Use this URL (replace `YOUR_CLIENT_ID`):
```
https://discord.com/api/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=2147485696&scope=bot%20applications.commands
```

Or generate an invite in Developer Portal → OAuth2 → URL Generator:
- Scopes: `bot`, `applications.commands`
- Permissions: `Send Messages`, `Embed Links`, `Attach Files`, `Use Slash Commands`

### 7. Create the Bowler Role

Create a role called exactly **"Bowler"** in your server. Anyone with this role (or Administrator permissions) can start/end prediction sessions.

### 8. Start the Bot

```bash
# Development (with auto-reload)
npm run dev

# Production
npm run build
npm start
```

## Commands

| Command | Description | Permissions |
|---------|-------------|-------------|
| `/startprediction [bowler]` | Start a new prediction session | Bowler role or Admin |
| `/endsession [score] [photo?]` | End session and announce winner | Bowler role or Admin |
| `/cancelsession` | Cancel without recording stats | Bowler role or Admin |
| `/guesses` | View current session guesses | Everyone |
| `/leaderboard` | View top predictors | Everyone |
| `/mystats` | View your personal stats | Everyone |

## How It Works

1. Someone with the Bowler role runs `/startprediction @John`
2. Bot posts an embed with a "Make Your Guess" button
3. Users click the button → modal pops up → they type their guess (0-900)
4. After bowling, run `/endsession 587` (optionally attach a photo)
5. Bot announces the winner and updates everyone's stats!

## Database

Stats are stored in `bowling.db` (SQLite) in the project root. The database is created automatically on first run.

To reset all stats, just delete `bowling.db` and restart the bot.

## Hosting

For 24/7 uptime, you can host this on:
- **Your own server/VPS** (you've got AWS experience!)
- **Railway** (free tier available)
- **Fly.io** (free tier available)  
- **A Raspberry Pi** at home

## Customization

### Change the role name
Edit `BOWLER_ROLE_NAME` in `src/index.ts`:
```typescript
const BOWLER_ROLE_NAME = 'Bowler'; // Change to whatever you want
```

### Change quick guess buttons (if you want them back)
The code is set up to easily add preset buttons - let me know if you change your mind!
