# CryptoVote v0.2

A secure, blockchain-inspired electronic voting system implementing cryptographic verification and decentralized principles for transparent election auditing.

## Project Structure

```
.
├── package.json
├── public/                # Frontend entry points (HTML)
│   ├── admin.html         # Administrative dashboard
│   ├── index.html         # Main landing page
│   └── login.html         # User authentication
├── scripts/               # Utility scripts
│   ├── generateKeys.js    # RSA/ECC Keypair generation
│   └── verifyChain.js     # Blockchain integrity validation
├── server.js              # Express.js server entry point
└── src/
    ├── controllers/       # Route handlers
    ├── crypto/            # Cryptographic primitives and utilities
    ├── database/          # Database connection and schemas
    ├── middleware/        # Express middleware (Error handling)
    └── services/          # Core logic (Voting, Auditing, Chain management)
```

## Features

* **Cryptographic Integrity**: Uses public-key cryptography for vote signing and verification.
* **Immutable Chain**: Implements a sequential data structure to prevent unauthorized modification of election data.
* **Audit Service**: Built-in verification mechanisms to ensure every vote is accounted for and untampered.
* **Separation of Concerns**: Modular architecture separating cryptographic logic, database operations, and API routing.

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/username/cryptovotev0.2.git
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Generate cryptographic keys:
   ```bash
   node scripts/generateKeys.js
   ```

## Usage

1. Start the server:
   ```bash
   node server.js
   ```

2. Access the application:
   * Voter Interface: `http://localhost:3000/index.html`
   * Admin Panel: `http://localhost:3000/admin.html`

3. Verify the chain integrity:
   ```bash
   node scripts/verifyChain.js
   ```

## Security

This project utilizes `cryptoUtils.js` for all sensitive operations, ensuring that hash chains and digital signatures are handled through standardized cryptographic protocols.
