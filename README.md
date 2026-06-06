# CasperCounter — Counter dApp on Casper Network

A full-stack decentralized application (dApp) demonstrating smart contract deployment and interaction on the [Casper Network](https://casper.network).

The project includes a **Rust smart contract** (counter) compiled to WebAssembly, a **Node.js deploy script**, and a **browser-based frontend** that lets you read and increment the counter via real blockchain transactions.

## Live Demo

> Contract deployed on Casper Testnet:  
> `hash-9dee3c5fc3901bc9db1b2cb92064e57a1834ebf385bec3d961be372261983274`  
> [View on Testnet Explorer →](https://testnet.cspr.live/contract/9dee3c5fc3901bc9db1b2cb92064e57a1834ebf385bec3d961be372261983274)

---

## Project Structure

```
casperhack/
├── counter/               # Rust smart contract (WebAssembly)
│   ├── contract-v1/       # Counter contract source (Rust)
│   ├── tests/             # Contract tests (casper-engine-test-support)
│   └── Makefile           # Build commands
├── client/                # Browser frontend (Vite + vanilla JS)
│   ├── index.html
│   ├── app.js             # Main dApp logic (key management, RPC calls)
│   ├── style.css
│   └── vite.config.js
├── deploy.js              # CLI deploy script (Node.js)
├── keys/                  # Key storage (not committed — see .gitignore)
└── package.json
```

---

## How It Works

### Smart Contract (Rust → WASM)

The contract is written in Rust and compiled to WebAssembly. It stores a single `count` value in the Casper Global State and exposes one entry point:

- **`counter_inc`** — increments the counter by 1

Once deployed, the contract lives at a deterministic hash address and **cannot be modified**. Every call to `counter_inc` creates a signed transaction on-chain.

### Frontend (Browser)

The web UI connects directly to a Casper RPC node and allows you to:

- 🔑 **Generate** a new Secp256K1 keypair (stored in localStorage)
- 📥 **Import** an existing PEM private key
- 💰 **Check balance** of your account
- 📖 **Read** the current counter value from the blockchain
- ➕ **Increment** the counter by sending a real signed transaction

---

## Getting Started

### Prerequisites

- [Rust + Cargo](https://rustup.rs/)
- [Node.js](https://nodejs.org/) v18+
- A Casper Testnet account with CSPR (get faucet tokens at [testnet.cspr.live](https://testnet.cspr.live))

### 1. Build the Smart Contract

```bash
cd counter
make prepare       # Install wasm32 target and prerequisites
make build-contract
```

The compiled `.wasm` file will be at `counter/contract-v1/target/wasm32-unknown-unknown/release/counter.wasm`.

### 2. Deploy the Contract

```bash
# Install dependencies
npm install

# Place your Secp256K1 PEM key at keys/secret_key.pem
# then run:
node deploy.js
```

The deploy script will:
1. Load your private key
2. Read the compiled WASM
3. Send a `Deploy` transaction to Casper Testnet
4. Wait for block confirmation and print the contract hash

### 3. Run the Frontend

```bash
cd client
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

In the UI:
1. Import your PEM key or generate a new one
2. Switch network to **Casper Testnet**
3. Click **"Получить значение"** to read the counter
4. Click **"Увеличить (+1)"** to send a real on-chain transaction

---

## Tech Stack

| Layer | Technology |
|---|---|
| Smart Contract | Rust, `casper-contract` crate, WebAssembly |
| Blockchain | [Casper Network](https://casper.network) (Testnet) |
| Deploy Script | Node.js, `casper-js-sdk` |
| Frontend | Vanilla JS, Vite, `casper-js-sdk` |
| Cryptography | Secp256K1 keypairs |

---

## Key Notes

- **Gas cost:** Each `counter_inc` call costs ~0.76 CSPR on Testnet
- **Keys:** Never commit your `keys/` directory — it is in `.gitignore`
- **SDK version:** Uses `casper-js-sdk@2.x` with custom RPC workarounds for Casper 2.0 compatibility
- **Simulator mode:** The UI has a built-in simulator for testing without spending CSPR

---

## License

MIT
