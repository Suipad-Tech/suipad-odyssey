# Changelog

## [1.8.0] - 2026-01-08
- Stabilize claimjob: retry failed on-chain reads up to 3 times before skipping
- Update project description and keywords in package.json
- General code cleanup and comment hygiene across all modules

## [1.7.1] - 2025-12-10
- Fix task step-order validation allowing out-of-order completion under edge case
- Minor code cleanup: remove unused imports in discord_app and twitter_app

## [1.7.0] - 2025-11-18
- Add graceful shutdown handler to drain in-flight DB connections on SIGTERM
- Improve cron job logging: include wallet count and processing duration

## [1.6.1] - 2025-10-20
- Fix confirm-claim job skipping records where claimAddress equals zero address

## [1.6.0] - 2025-09-15
- Upgrade axios, ethers, and discord.js to latest patch versions
- Update mysql2 to resolve CVE in older binary protocol handling

## [1.5.1] - 2025-08-22
- Patch Twitter API token refresh to handle 401 without crashing the process

## [1.5.0] - 2025-07-16
- Update RPC endpoint configuration for improved latency
- Add connection timeout handling to prevent hanging DB queries

## [1.4.1] - 2025-06-28
- Fix nonce type coercion causing signature mismatch on certain RPC providers

## [1.4.0] - 2025-06-12
- Refactor bot and Discord routing into separate Express sub-apps
- Improve invite count query to use indexed wallet_address column

## [1.3.1] - 2025-05-26
- Fix expired claim records not reverting frozen balance back to available balance

## [1.3.0] - 2025-05-08
- Add claim start timestamp gate to prevent premature withdrawals
- Clean up residual debug output across all service modules

## [1.2.1] - 2025-04-21
- Fix Discord server verification returning wrong membership status for banned users

## [1.2.0] - 2025-04-02
- Fix wallet address case sensitivity in claim on-chain verification
- Increase MySQL connection pool size to handle peak load

## [1.1.1] - 2025-03-18
- Improve error handling in claimservice: log and surface rollback failures
- Remove leftover debug console.log statements from taskservice

## [1.1.0] - 2025-03-04
- Fix Telegram group ID format inconsistency causing false-negative membership checks
- Correct token decimal precision (18 decimals) in claim amount calculation

## [1.0.1] - 2025-02-19
- Fix null father_wallet_address stored when invite code is missing or invalid

## [1.0.0] - 2025-02-08
- Fix deadlock in concurrent claim transactions via explicit row-level locking
- Improve task-progress query performance with composite index hints
- Add auto-verification for Twitter-connected wallets on task check

## [0.9.1] - 2025-01-27
- Fix invite code lookup returning stale results under concurrent registrations

## [0.9.0] - 2025-01-16
- Fix session expiry edge case for long-lived wallet connections
- Resolve CORS origin mismatch for additional frontend domains

## [0.8.0] - 2024-12-23
- Added EIP-712 token claim signing service
- Added scheduled cron job for daily token unlock
- Added claim REST API endpoints for withdrawal flow

## [0.7.0] - 2024-11-28
- Implemented Discord server membership verification
- Added Discord application routing

## [0.6.0] - 2024-11-12
- Integrated Telegram bot instance
- Implemented Telegram group membership verification
- Added Telegram bot API routing

## [0.5.0] - 2024-10-18
- Integrated Twitter API v2 OAuth client
- Added Twitter follow-verification routes

## [0.4.0] - 2024-09-30
- Implemented multi-step task progress tracking
- Added task REST API routes

## [0.3.0] - 2024-09-12
- Implemented wallet signature-based authentication
- Bootstrapped Express server with full middleware stack

## [0.2.0] - 2024-08-23
- Added MySQL connection pool (mysql2/promise)
- Added Redis client for session management
- Added base HTTP response utilities

## [0.1.0] - 2024-07-03
- Initialize project structure
- Add project configuration module
- Set up npm dependencies
