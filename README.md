# Suipad Airdrop Backend

A Node.js backend service powering the **Suipad Airdrop** platform. It handles wallet-based authentication, multi-step airdrop task verification (Twitter, Telegram, Discord), and on-chain token claim signing via EIP-712.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Configuration](#configuration)
- [Database Schema](#database-schema)
- [Running the Project](#running-the-project)
- [API Reference](#api-reference)
  - [User](#user-routes-user)
  - [Task](#task-routes-task)
  - [Twitter](#twitter-routes-twitter)
  - [Telegram Bot](#telegram-bot-routes-bot)
  - [Discord](#discord-routes-discord)
  - [Claim](#claim-routes-claim)
- [Background Jobs](#background-jobs)
- [Token Claim Flow](#token-claim-flow)
- [Social Integration Details](#social-integration-details)
- [Response Format](#response-format)
- [Security Notes](#security-notes)

---

## Overview

Suipad Airdrop Backend is a REST API server that manages the full lifecycle of an airdrop campaign:

1. **User onboarding** — wallet-signature login, invite-code referral system
2. **Task execution** — users complete social tasks (follow on Twitter, join Telegram group, join Discord server) to earn airdrop allocations
3. **Token vesting** — earned tokens are held in a lock balance and released daily over a vesting period
4. **Token claim** — users request an EIP-712 signature from the backend and submit it to an on-chain smart contract to withdraw released tokens

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Frontend (Web3 DApp)                    │
└──────────────────────────────┬──────────────────────────────────┘
                               │  HTTP / REST
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Express HTTP Server (:9000)                  │
│                         service/app.js                         │
│                                                                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐           │
│  │/user     │ │/task     │ │/twitter  │ │/bot      │  ...      │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘           │
│                                                                  │
│  Middleware: CORS · express-session (Redis store) · JSON body   │
└──────┬────────────────────────┬────────────────────────────────┘
       │                        │
       ▼                        ▼
┌─────────────┐        ┌────────────────┐
│   MySQL DB  │        │  Redis (:6379) │
│  (airdrop)  │        │  Session store │
│             │        │  OAuth tokens  │
└─────────────┘        └────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                  Background Jobs (service/claim/claimjob.js)   │
│                                                                  │
│  ┌──────────────────────────────────┐                           │
│  │ confirmClaimResult  every 1 min  │  Poll on-chain contract   │
│  └──────────────────────────────────┘  to confirm claims       │
│  ┌──────────────────────────────────┐                           │
│  │ unlockToken        19:51 daily   │  Release daily vesting    │
│  └──────────────────────────────────┘  from lock balance       │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│               Social Platform Integrations                      │
│                                                                  │
│  Twitter (OAuth 1.0a)  ──►  twitter-api-v2                     │
│  Telegram              ──►  node-telegram-bot-api (polling)    │
│  Discord               ──►  discord.js (bot + OAuth2)          │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│             On-Chain Layer (Merlin Chain / BSC)                 │
│                                                                  │
│  web3.js  ──►  BSC RPC (wallet signature verification)         │
│  ethers   ──►  Merlin Chain RPC (claim contract interaction)   │
└─────────────────────────────────────────────────────────────────┘
```

### Request Flow (Authenticated Route)

```
Client ──► Express middleware ──► isAuthenticated (session check)
       ──► Route handler ──► MySQL query ──► JSON response
```

### Twitter OAuth Flow

```
Client ──► GET /twitter/oauth_url  ──► Twitter OAuth1 request token
                                   ──► Redis: store (oauth_token → secret, oauth_token → wallet)
       ◄── authUrl returned

Client ──► Twitter Authorization page
Twitter ──► GET /twitter/xoauth?oauth_token=...&oauth_verifier=...
         ──► Redis: retrieve secret + wallet
         ──► Exchange for access token ──► fetch Twitter user info
         ──► MySQL: update users.twitter_id
         ──► Redirect to frontend
```

### Discord OAuth Flow

```
Client ──► GET /discord/oauth_url ──► Discord OAuth2 URL returned
Client ──► Discord Authorization
Discord ──► GET /discord/doauth?code=... ──► Exchange code for access token
          ──► Fetch Discord user info ──► MySQL: update users.dc_id
          ──► Redirect to frontend
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (ESM, `"type": "module"`) |
| Web Framework | Express.js 4 |
| Database | MySQL 8 via `mysql2/promise` (connection pool) |
| Cache / Session | Redis 7 via `redis` + `connect-redis` |
| Blockchain (auth) | BSC Mainnet via `web3.js` |
| Blockchain (claim) | Merlin Chain via `ethers` v6 |
| Twitter | `twitter-api-v2` (OAuth 1.0a) |
| Telegram | `node-telegram-bot-api` (polling mode) |
| Discord | `discord.js` v14 (bot) + Discord OAuth2 via `axios` |
| Scheduler | `cron` |
| Crypto | Node built-in `crypto` |

---

## Project Structure

```
suipad-airdrop-be/
├── config/
│   └── config.js              # All secrets and runtime config (DB, Twitter, Claim, TG, Discord)
├── service/
│   ├── app.js                 # Express app entry point — wires all routers, starts server on :9000
│   ├── base_app.js            # Shared middleware: isAuthenticated, response helpers, delay utility
│   ├── db.js                  # MySQL connection pool (getConnection / releaseConnection / query)
│   ├── redisClient.js         # Redis client singleton (connected on module load)
│   │
│   ├── user_app.js            # /user routes: login, logout, check_login, info
│   ├── task_app.js            # /task routes: airdrop list, task list, progress, task completion
│   ├── twitter_app.js         # /twitter routes: OAuth URL generation, OAuth callback
│   ├── bot_app.js             # /bot routes: Telegram bot connect URL
│   ├── discord_app.js         # /discord routes: Discord OAuth URL, callback handler
│   ├── claim_app.js           # /claim routes: balance info, EIP-712 signature generation
│   │
│   ├── taskservice.js         # Core task logic: queryTaskProgress, finishTask, autoUpdateTask
│   ├── twitterClient.js       # Shared Twitter API client instance
│   ├── tgbotInstance.js       # Telegram bot singleton (polling)
│   ├── tgbot.js               # Telegram: /start handler, checkHasJoinTgGroup
│   ├── discordService.js      # Discord: OAuth2 token exchange, checkHasJoinDcServer
│   │
│   └── claim/
│       ├── claimservice.js    # Token claim logic: unlockToken, claimToken, claimSign, confirmClaimResult, generateClaimData
│       └── claimjob.js        # Cron jobs: confirmClaimResult (every min), unlockToken (daily 19:51)
├── changelog.md
├── package.json
└── README.md
```

---

## Prerequisites

- **Node.js** ≥ 18 (ESM support required)
- **MySQL** 8.x
- **Redis** 7.x (local, default port 6379)
- Twitter Developer App (OAuth 1.0a, with read permissions)
- Telegram Bot token (from @BotFather)
- Discord Application (Bot token + OAuth2 Client ID/Secret)
- A funded signer wallet private key (for EIP-712 claim signing on Merlin Chain)

---

## Configuration

All configuration lives in **`config/config.js`**. Edit this file before starting the server. The file must export the following named objects/values:

```js
// config/config.js

// ── Database ──────────────────────────────────────────────────────
export const database = {
    host: 'YOUR_MYSQL_HOST',
    port: '3306',
    user: 'YOUR_DB_USER',
    password: 'YOUR_DB_PASSWORD',
    database: 'airdrop',
    maxIdle: 500,
    connectionLimit: 500,
};

// ── Session / CORS ────────────────────────────────────────────────
export const crosHost = 'https://your-frontend-domain.com';   // CORS allowed origin
export const domain   = '.your-domain.com';                   // Cookie domain

// ── Twitter OAuth 1.0a ────────────────────────────────────────────
export const twitterApiConfig = {
    apiKey:            'YOUR_TWITTER_APP_KEY',
    apiKeySecret:      'YOUR_TWITTER_APP_SECRET',
    accessToken:       'YOUR_TWITTER_ACCESS_TOKEN',
    accessTokenSecret: 'YOUR_TWITTER_ACCESS_TOKEN_SECRET',
    callBackUrl:       'https://your-api-domain.com/twitter/xoauth',
    redirectUrl:       'https://your-frontend-domain.com/oauth-result?msg=',
};

// ── Telegram ──────────────────────────────────────────────────────
export const tgConfig = {
    token:      'YOUR_TELEGRAM_BOT_TOKEN',
    connectUrl: 'https://t.me/YourBotName?start=',  // wallet address appended
};

// ── Discord ───────────────────────────────────────────────────────
// CLIENT_ID, CLIENT_SECRET, botToken are set directly in service/discordService.js
// (move them here and import as needed)

// ── On-Chain Claim (Merlin Chain) ─────────────────────────────────
export const claimConfig = {
    rpc:                 'https://rpc.merlinchain.io',
    contract:            '0xYOUR_CLAIM_CONTRACT_ADDRESS',
    rewardToken:         '0xYOUR_ERC20_TOKEN_ADDRESS',
    signer:              '0xYOUR_SIGNER_PRIVATE_KEY',       // keep secret!
    typeHash:            '0x...',                            // CLAIM_TYPEHASH
    domainSeparator:     '0x...',                            // EIP-712 domain separator
    claimStartTimestamp: 1713355200000,                      // Unix ms: earliest claim time
    tokenDecimals:       18,
    abi:                 [ /* ClaimReward contract ABI */ ],
};
```

> **Important:** `config/config.js` contains secrets (private key, API tokens, DB password). Never commit it to a public repository. Add it to `.gitignore`.

### Redis

Redis is expected at `redis://127.0.0.1:6379`. To use a different address, edit `service/redisClient.js`:

```js
const client = redis.createClient({ url: 'redis://YOUR_HOST:6379' });
```

---

## Database Schema

The following tables are required in the `airdrop` MySQL database.

### `users`

Stores registered wallet users.

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | Primary identifier (EVM address) |
| `father_wallet_address` | VARCHAR | Referrer's wallet address (nullable) |
| `invite_code` | VARCHAR | Unique invite code generated at registration |
| `twitter_id` | VARCHAR | Linked Twitter user ID (nullable) |
| `tg_id` | VARCHAR | Linked Telegram chat ID (nullable) |
| `dc_id` | VARCHAR | Linked Discord user ID (nullable) |
| `dc_user_name` | VARCHAR | Discord username (nullable) |

### `job_info`

Airdrop campaign definitions.

| Column | Type | Description |
|---|---|---|
| `job_id` | VARCHAR | Unique campaign identifier |
| `name` | VARCHAR | Campaign display name |
| `description` | TEXT | Campaign description |
| `start_time` | BIGINT | Campaign start (Unix ms) |
| `end_time` | BIGINT | Campaign end (Unix ms) |
| `claim_start_time` | BIGINT | Earliest claim time (Unix ms) |
| `cover_image` | VARCHAR | Cover image URL |
| `logo` | VARCHAR | Logo image URL |
| `illustration` | VARCHAR | Illustration image URL |
| `tags` | JSON | Array of tag strings |

### `task_info`

Individual tasks within a campaign. Tasks are ordered by `step`.

| Column | Type | Description |
|---|---|---|
| `id` | INT | Primary key |
| `job_id` | VARCHAR | FK → `job_info.job_id` |
| `step` | INT | Step order (1-based) |
| `task_type` | VARCHAR | See [Task Types](#task-types) |
| `content` | TEXT | Display text for the task |
| `action` | VARCHAR | CTA label or URL |
| `extend_content` | VARCHAR | Extra data (e.g. Telegram group ID, Discord server ID) |

#### Task Types

| `task_type` value | Description | Auto-verified? |
|---|---|---|
| `connect_twitter` | Link a Twitter account via OAuth | ✅ Yes (checks `twitter_id`) |
| `join_tg_group` | Join a Telegram group | ✅ Yes (bot API check) |
| `join_dc_group` | Join a Discord server | ✅ Yes (bot API check) |
| `follow_twitter` | Follow a Twitter account | ❌ Manual (5s delay) |
| `share_twitter` | Share/retweet a post | ❌ Manual (5s delay) |
| `like_comment_twitter` | Like or comment on a post | ❌ Manual (5s delay) |
| `check_wallet` | Generic wallet-based task | ❌ Manual |

### `task_progress`

Per-user task completion state for each campaign.

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `job_id` | VARCHAR | FK → `job_info.job_id` |
| `progress` | JSON | Array of step results (e.g. `[1, 0, 1]`); `1` = done, `0` = pending |

### `tg_group_member`

Cache of verified Telegram group memberships.

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `tg_group_id` | VARCHAR | Telegram group/channel ID |

### `dc_group_member`

Cache of verified Discord server memberships.

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `dc_group_id` | VARCHAR | Discord guild (server) ID |
| `dc_id` | VARCHAR | Discord user ID |

### `wallet_lock_balance`

Vesting schedule per wallet. Populated when a user completes tasks and earns an airdrop allocation.

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `total_amount` | DECIMAL | Total airdrop tokens allocated |
| `realse_amount` | DECIMAL | Total tokens released so far |
| `balance` | DECIMAL | Remaining locked balance |
| `unfreeze_amount` | DECIMAL | Tokens to release each vesting day |
| `remain_days` | INT | Remaining vesting days |

### `wallet_claim_balance`

Claimable balance (tokens released from vesting but not yet claimed on-chain).

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `balance` | DECIMAL | Available to claim |
| `freeze` | DECIMAL | In-flight claim (awaiting on-chain confirmation) |
| `claimed` | DECIMAL | Total already claimed |

### `wallet_claim_record`

Audit log of each claim request.

| Column | Type | Description |
|---|---|---|
| `id` | BIGINT | Auto-increment primary key (used as `recordId` in EIP-712) |
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `amount` | DECIMAL | Amount requested |
| `nonce` | BIGINT | On-chain nonce at time of signing |
| `expire_at` | BIGINT | Expiry timestamp (Unix ms, deadline + 10 min) |
| `result` | TINYINT | `0` pending, `1` success, `2` expired/failed |

### `wallet_unlock_record`

History of each daily vesting unlock event.

| Column | Type | Description |
|---|---|---|
| `wallet_address` | VARCHAR | FK → `users.wallet_address` |
| `amount` | DECIMAL | Amount unlocked |
| `unlock_day` | INT | Remaining days value at unlock time |

---

## Running the Project

### Install Dependencies

```bash
npm install
```

### Start the HTTP API Server

```bash
node service/app.js
```

The server listens on **port 9000**.

### Start the Background Jobs (Cron)

The cron jobs run in a **separate process**:

```bash
node service/claim/claimjob.js
```

> Both processes must run simultaneously in production. Use a process manager such as **PM2**:
>
> ```bash
> pm2 start service/app.js --name "airdrop-api"
> pm2 start service/claim/claimjob.js --name "airdrop-jobs"
> pm2 save
> ```

### Development (with watch)

```bash
node --watch service/app.js
```

---

## API Reference

All routes return JSON. See [Response Format](#response-format) for the envelope structure.

Routes marked 🔒 require an active session (wallet must be logged in).

---

### User Routes `/user`

#### `GET /user/login`

Authenticate with a wallet signature. Creates a new user if the wallet has not been seen before. Sets an HTTP session cookie on success.

**Query Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `addr` | string | ✅ | EVM wallet address |
| `sign` | string | ✅ | Signature of the message `"Welcome to SuipadAirdrop:\n{addr}"` |
| `code` | string | ❌ | Invite code of the referrer |

**Logic**

1. Recover the signing address from the signature using `web3.eth.accounts.recover`.
2. Compare against `addr` (case-insensitive). Return 400 if invalid.
3. If the wallet exists → create session, return success.
4. If new wallet → look up referrer via `code`, insert new user with generated invite code, create session.

**Response (success)**

```json
{ "code": 200, "message": "SUCCESS", "data": true }
```

---

#### `GET /user/logout`

Destroys the current session.

**Response (success)**

```json
{ "code": 200, "message": "SUCCESS", "data": true }
```

---

#### `GET /user/check_login` 🔒

Returns the wallet address of the current session.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": { "walletAddress": "0xABC..." }
}
```

---

#### `GET /user/info` 🔒

Returns the user's profile including their invite code and number of referrals.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": {
    "walletAddress": "0xABC...",
    "inviteCode": "lp4k2af3",
    "inviteCount": 12
  }
}
```

---

### Task Routes `/task`

#### `GET /task/airdrop_list`

Returns all active airdrop campaigns.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": [
    {
      "name": "Campaign Name",
      "jobId": "job_001",
      "description": "Complete tasks to earn tokens",
      "startTime": 1700000000000,
      "endTime":   1710000000000,
      "claimStimeTime": 1713355200000,
      "coverImage": "https://...",
      "logo": "https://...",
      "illustration": "https://...",
      "tags": ["DeFi", "Layer2"]
    }
  ]
}
```

---

#### `GET /task/airdrop_info`

Returns details of a single campaign.

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `jobId` | ✅ | Campaign ID |

**Response** — same shape as a single element from `/task/airdrop_list`.

---

#### `GET /task/task_list`

Returns all tasks for a campaign, ordered by `step`.

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `jobId` | ✅ | Campaign ID |

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": [
    {
      "taskId": 1,
      "step": 1,
      "taskType": "connect_twitter",
      "content": "Connect your Twitter account",
      "action": "Connect"
    },
    {
      "taskId": 2,
      "step": 2,
      "taskType": "join_tg_group",
      "content": "Join our Telegram group",
      "action": "Join"
    }
  ]
}
```

---

#### `GET /task/progress` 🔒

Returns the current user's task progress for a campaign. Auto-advances verifiable steps (Twitter link, Telegram join, Discord join) before returning.

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `jobId` | ✅ | Campaign ID |

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": [1, 1, 0]
}
```

Each element corresponds to a task step: `1` = completed, `0` = not completed, `2` = social account linked but not yet joined the required group.

---

#### `GET /task/check_wallet` 🔒

Marks a wallet-check task as complete for the authenticated user.

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `taskId` | ✅ | `task_info.id` |

---

#### `GET /task/follow_twitter` 🔒

Marks a Twitter follow task as complete. Includes a 5-second artificial delay to allow the follow action to propagate.

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `taskId` | ✅ | `task_info.id` |

---

#### `GET /task/share_twitter` 🔒

Marks a Twitter share/retweet task as complete (5-second delay).

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `taskId` | ✅ | `task_info.id` |

---

#### `GET /task/like_comment_twitter` 🔒

Marks a Twitter like/comment task as complete (5-second delay).

**Query Parameters**

| Parameter | Required | Description |
|---|---|---|
| `taskId` | ✅ | `task_info.id` |

---

### Twitter Routes `/twitter`

#### `GET /twitter/oauth_url` 🔒

Generates a Twitter OAuth 1.0a authorization URL. If the wallet has already linked a Twitter account, returns an empty object (no URL).

**Flow**

1. Generates an OAuth request token via `twitter-api-v2`.
2. Stores `oauth_token → oauth_token_secret` in Redis (TTL 300s).
3. Stores `oauth_token → wallet_address` in Redis (TTL 300s).
4. Returns the authorization URL.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": { "authUrl": "https://api.twitter.com/oauth/authorize?oauth_token=..." }
}
```

---

#### `GET /twitter/xoauth`

OAuth 1.0a callback endpoint. Called by Twitter after the user authorizes. Not called directly by the frontend.

**Query Parameters** (set by Twitter)

| Parameter | Description |
|---|---|
| `oauth_token` | OAuth request token |
| `oauth_verifier` | OAuth verifier |

**Flow**

1. Retrieves the stored `oauth_token_secret` and `wallet_address` from Redis.
2. Exchanges the token pair for an access token.
3. Fetches the Twitter user's `id_str`.
4. Saves `twitter_id` to the `users` table (only if not already linked).
5. Redirects the browser to the frontend result page.

---

### Telegram Bot Routes `/bot`

#### `GET /bot/connect_tg_bot_url` 🔒

Returns a deep-link URL that the user can open to connect their Telegram account. The link starts a conversation with the bot and passes the wallet address as the `/start` payload.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": { "url": "https://t.me/YourBot?start=0xABC..." }
}
```

**How Telegram connection works**

When the user clicks the link and sends `/start 0xABC...` to the bot:
1. The bot's `message` handler receives the update.
2. The handler looks up the wallet in the `users` table.
3. If the wallet is unlinked, it saves `msg.chat.id` as `tg_id` in the `users` table.

---

### Discord Routes `/discord`

#### `GET /discord/oauth_url` 🔒

Generates a Discord OAuth2 authorization URL using the `identify` scope.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": { "authUrl": "https://discord.com/oauth2/authorize?client_id=...&scope=identify&..." }
}
```

---

#### `GET /discord/doauth` 🔒

Discord OAuth2 callback. Called by Discord after the user authorizes.

**Query Parameters** (set by Discord)

| Parameter | Description |
|---|---|
| `code` | Discord authorization code |

**Flow**

1. Exchanges the authorization code for an access token via Discord's token endpoint.
2. Fetches the user's Discord ID and username from the Discord API.
3. Saves `dc_id` and `dc_user_name` to the `users` table (only if not already linked).
4. Redirects the browser to the frontend result page.

---

### Claim Routes `/claim`

#### `GET /claim/info` 🔒

Returns the current wallet's full token balance breakdown.

**Response**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": {
    "totalAirdrop": "1000",
    "totalRealse": "200",
    "balance": "150",
    "freeze": "50",
    "claimed": "0",
    "logo": "",
    "tokenName": ""
  }
}
```

| Field | Description |
|---|---|
| `totalAirdrop` | Total tokens allocated in the lock balance |
| `totalRealse` | Total tokens unlocked from vesting so far |
| `balance` | Available to claim now |
| `freeze` | Amount in a pending (in-flight) claim |
| `claimed` | Total successfully claimed on-chain |

---

#### `GET /claim/signature` 🔒

Generates an EIP-712 signature authorizing the wallet to claim its available balance from the on-chain contract.

**Flow** — see [Token Claim Flow](#token-claim-flow) for full details.

**Response (tokens available)**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": {
    "result": true,
    "v": 28,
    "r": "0x...",
    "s": "0x...",
    "amount": "150000000000000000000",
    "nonce": "3",
    "deadline": 1713356400,
    "token": "0x09401c470a76Ec07512EEDDEF5477BE74bac2338",
    "recordId": 42,
    "walletAddress": "0xABC...",
    "claimContract": "0xB6608DB27857346A3bd6cf38E950112BAd0feB7A"
  }
}
```

**Response (no balance or claim not started)**

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": { "result": false }
}
```

The frontend calls the claim contract's `claim()` function with these parameters (v, r, s, amount, nonce, deadline, token, recordId).

---

## Background Jobs

Defined in `service/claim/claimjob.js`. Start with `node service/claim/claimjob.js`.

### `confirmClaimResult` — Every 1 minute

Polls the on-chain `ClaimReward` contract to reconcile the status of pending claim records (`result = 0`) that have passed their expiry time.

**Logic per record**

- Calls `contract.claimedRecord(recordId)` to get the address that claimed this record on-chain.
- **Address matches wallet** → claim confirmed: `wallet_claim_balance.freeze -= amount`, `claimed += amount`, record `result = 1`.
- **Address is zero address (`0x0000...`)** → claim expired without on-chain call: `wallet_claim_balance.balance += amount`, `freeze -= amount`, record `result = 2`.

### `unlockToken` — Daily at 19:51 CST (Asia/Shanghai)

Processes vesting: for each wallet in `wallet_lock_balance` with `remain_days > 0` and sufficient locked balance:

1. Deducts `unfreeze_amount` from `balance`, decrements `remain_days`.
2. Credits `unfreeze_amount` to `wallet_claim_balance.balance` (creates row if absent).
3. Inserts an `wallet_unlock_record`.

---

## Token Claim Flow

```
User                     Backend                         Smart Contract
 │                          │                                  │
 │  GET /claim/signature     │                                  │
 ├─────────────────────────►│                                  │
 │                          │  1. Check claimStartTimestamp    │
 │                          │  2. Fetch on-chain nonce         │
 │                          │     nonces(walletAddress)  ──────►│
 │                          │◄─────────────────────────────────┤
 │                          │  3. claimToken():                │
 │                          │     - BEGIN TRANSACTION          │
 │                          │     - lock balance row           │
 │                          │     - move balance → freeze      │
 │                          │     - insert claim_record        │
 │                          │     - COMMIT                     │
 │                          │  4. generateClaimData():         │
 │                          │     - EIP-712 encode message     │
 │                          │     - keccak256 digest           │
 │                          │     - sign with signer key       │
 │                          │     - verify recovered address   │
 │◄─────────────────────────┤                                  │
 │  {v, r, s, amount, nonce,│                                  │
 │   deadline, recordId}    │                                  │
 │                          │                                  │
 │  call contract.claim()   │                                  │
 ├──────────────────────────┼─────────────────────────────────►│
 │                          │                                  │  verify EIP-712 sig
 │                          │                                  │  transfer tokens
 │                          │                                  │  store claimedRecord[recordId]
 │                          │                                  │
 │  (1 min later) cron job  │                                  │
 │                          │  confirmClaimResult()            │
 │                          │  claimedRecord(recordId) ────────►│
 │                          │◄─────────────────────────────────┤
 │                          │  update balance / mark result    │
```

### EIP-712 Message Structure

```js
{
  erc20Token: address,   // reward token contract
  to:         address,   // claimant wallet
  amount:     uint256,   // token amount (18 decimals)
  nonce:      uint256,   // on-chain nonce
  deadline:   uint256,   // Unix seconds, 10 minutes from now
  // recordId is also encoded in the hash for uniqueness
}
```

---

## Social Integration Details

### Telegram Membership Verification

`checkHasJoinTgGroup(walletAddress, groupId)` returns:

| Return | Meaning |
|---|---|
| `0` | Wallet has no linked Telegram account |
| `1` | User is a member of the group |
| `2` | User has a linked TG account but has left / not joined |

Successful membership is cached in `tg_group_member` to avoid repeated bot API calls.

### Discord Membership Verification

`checkHasJoinDcServer(walletAddress, serverId)` returns:

| Return | Meaning |
|---|---|
| `0` | Wallet has no linked Discord account |
| `1` | User is a member of the server |
| `2` | User has a linked Discord account but is not in the server |

The Discord bot fetches all guild members and checks by `dc_id`. Successful membership is cached in `dc_group_member`.

---

## Response Format

All API responses use a consistent JSON envelope:

```json
{
  "code": 200,
  "message": "SUCCESS",
  "data": <payload>
}
```

| `code` | Meaning |
|---|---|
| `200` | Success |
| `400` | Bad request (e.g. invalid signature) |
| `401` | Unauthorized (session missing or expired) |
| `500` | Server error |

HTTP status codes mirror the `code` field for standard errors; success responses always use HTTP 200.

---

## Security Notes

- **Wallet Authentication**: The login endpoint recovers the signing address from the Web3 personal sign message `"Welcome to SuipadAirdrop:\n{addr}"`. Any mismatch returns 400. This prevents replay attacks as the message is address-specific.
- **Session Security**: Sessions are stored server-side in Redis. The cookie is HTTP-only and scoped to the configured domain with a 1-hour TTL.
- **Claim Transaction Safety**: The `claimToken` function uses a MySQL transaction with row-level locking to prevent double-spending under concurrent requests.
- **EIP-712 Signing Key**: The `claimConfig.signer` private key must be kept confidential. It is the backend signer whose corresponding address is registered in the on-chain `ClaimReward` contract.
- **OAuth Token Temporary Storage**: Twitter OAuth tokens are stored in Redis with a 300-second TTL and are deleted after use.
- **Config File**: `config/config.js` contains all secrets. Ensure it is excluded from version control in production.
