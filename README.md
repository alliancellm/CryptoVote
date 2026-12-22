# CryptoVote

Tamper-evident electronic voting system built with **Node.js**, **Express**, **SQLite**, and Node's native `crypto` module — combining **RSA-4096-OAEP** ballot encryption, a **SHA-256** hash chain, **HMAC-SHA256** voter anonymization, and **AES-256-GCM** encrypted audit logs.

## Cryptographic & Security Architecture

| Layer | Primitive / Mechanism | Purpose |
| --- | --- | --- |
| **Voter Deduplication** | `SHA-256(voterId)` | Prevents double voting without ever storing plaintext national IDs (`voters.voter_hash`). |
| **Voter Anonymity** | `HMAC-SHA256(voterId, TOKEN_HMAC_SECRET)` | Produces a deterministic, non-reversible anonymous receipt token written only to the audit log, never linked to a ballot. |
| **Digital Ballot Envelope** | `RSA-4096` with `OAEP-SHA256` | Ballots are encrypted with the election public key before insertion; only the private key can decrypt them during tallying. |
| **Tamper-Evident Ledger** | `H_n = SHA256(encrypted_vote || prev_hash || timestamp)` | Links every ballot to the previous block starting from `GENESIS`. Modifying or deleting any row breaks the chain. |
| **Encrypted Audit Log** | `AES-256-GCM` (NDJSON in `data/audit.log.enc`) | Each audit entry (`blockId`, `anonymousToken`, `currentHash`, `timestamp`) is encrypted at rest with a unique 96-bit IV and authentication tag. |
| **Admin Authentication** | `JWT` in `HttpOnly` cookie (`cv_session`) | Protects tallying, integrity checks, and audit logs. Supports constant-time plaintext or `bcrypt` hashed `ADMIN_PASSWORD`, `helmet` headers, and rate limiting. |

## Project Structure

```text
.
├── server.js                          # Express app, security middleware, auth & routes
├── package.json
├── .env.example                       # Environment variable template
├── public/
│   ├── index.html                     # Voter ballot UI (/)
│   ├── login.html                     # Admin login UI (/login)
│   └── admin.html                     # Admin dashboard (/admin)
├── scripts/
│   ├── generateKeys.js                # Generates RSA-4096, AES-256, HMAC & JWT secrets
│   └── verifyChain.js                 # Standalone offline hash-chain verifier CLI
└── src/
    ├── controllers/
    │   ├── voteController.js          # POST /api/vote validation & handler
    │   └── resultsController.js       # Tally, integrity, candidates & audit handlers
    ├── crypto/
    │   └── cryptoUtils.js             # Native Node.js crypto primitives
    ├── database/
    │   └── db.js                      # SQLite3 WAL setup, schema & serialized transactions
    ├── middleware/
    │   └── errorHandler.js            # Global Express error handler
    └── services/
        ├── voteService.js             # Atomic vote casting workflow
        ├── chainService.js            # Chain verification & private-key tallying
        └── auditService.js            # AES-256-GCM NDJSON audit log reader/writer
```

## Getting Started

### Prerequisites

- **Node.js** `>= 18.0.0`
- **npm**

### Installation & Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` from `.env.example` and configure candidates and admin password:
   ```bash
   cp .env.example .env
   ```

3. Generate cryptographic keys (RSA-4096 keypair, AES-256 key, HMAC secret, and JWT secret if empty):
   ```bash
   npm run generate-keys
   ```

4. Start the server:
   ```bash
   npm start
   ```
   Or with auto-reload during development:
   ```bash
   npm run dev
   ```

5. Open the application:
   - **Voter Portal:** `http://localhost:3000/`
   - **Admin Login:** `http://localhost:3000/login`
   - **Admin Console:** `http://localhost:3000/admin`

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | HTTP server port |
| `NODE_ENV` | No | `development` | Runtime environment (`development` / `production`) |
| `COOKIE_SECURE` | No | `false` | Set to `true` when serving over HTTPS |
| `CANDIDATES` | Yes | — | Comma-separated candidate names (e.g. `Candidate A,Candidate B,Candidate C`) |
| `ADMIN_PASSWORD` | Yes | `admin123` | Admin password (plaintext or `$2b$` bcrypt hash) |
| `JWT_SECRET` | Yes | — | Secret key for signing admin session JWTs |
| `RSA_PUBLIC_KEY_B64` | Yes | — | Base64-encoded RSA-4096 SPKI public key |
| `RSA_PRIVATE_KEY_B64` | Yes | — | Base64-encoded RSA-4096 PKCS#8 private key |
| `AES_SECRET_HEX` | Yes | — | 64-char hex (32-byte) AES-256-GCM key |
| `TOKEN_HMAC_SECRET` | Yes | — | Hex secret for HMAC-SHA256 anonymous tokens |

> **Note:** Never commit `.env`, `data/`, `*.db`, or `*.enc` files. They are excluded via `.gitignore`.

## API Endpoints

### Public Endpoints

- `GET /api/health` — Service health check
- `GET /api/candidates` — Returns the configured candidate list
- `POST /api/vote` — Casts an encrypted ballot (`{ "voterId": "11-digit-id", "candidate": "Name" }`)

### Protected Admin Endpoints (`cv_session` cookie required)

- `POST /api/admin/login` — Authenticates admin and sets `HttpOnly` JWT cookie (rate-limited: 5 failed attempts / 15 min)
- `POST /api/admin/logout` — Clears session cookie
- `GET /api/admin/me` — Returns current admin session info
- `GET /api/integrity` — Verifies the SHA-256 hash chain without decrypting ballots
- `GET /api/results` — Verifies the chain, decrypts ballots with the RSA private key, and returns candidate tallies
- `GET /api/audit-log` — Returns decrypted AES-256-GCM audit log entries
- `GET /api/audit-log/raw` — Returns raw encrypted audit log records (`iv`, `authTag`, `ciphertext`)

## Offline Chain Verification

You can verify ledger integrity directly against `data/cryptovote.db` without running the web server or needing the RSA private key:

```bash
npm run verify-chain
```

- Exit code `0`: Hash chain is intact.
- Exit code `1`: Tampering or deletion detected (reports the first broken block ID).

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE) (`GPL-3.0`).
