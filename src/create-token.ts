import {
    Connection,
    Keypair,
    clusterApiUrl,
    LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
    createMint,
    getOrCreateAssociatedTokenAccount,
    mintTo,
    getMint,
} from "@solana/spl-token";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
    createMetadataAccountV3,
    findMetadataPda,
} from "@metaplex-foundation/mpl-token-metadata";
import {
    publicKey,
    signerIdentity,
    createSignerFromKeypair,
} from "@metaplex-foundation/umi";
import * as fs from "fs";
import * as path from "path";

// ============================================================
//  OSM (Open Sesame) Token Creator
// ============================================================
//  This script does everything in one run:
//    1. Creates the SPL Token mint
//    2. Creates a treasury token account
//    3. Mints the initial supply
//    4. Adds Metaplex metadata (name, symbol, icon)
// ============================================================

// ── Configuration ───────────────────────────────────────────
const CONFIG = {
    // Token details
    name: "Open Sesame",
    symbol: "OSM",
    decimals: 6,
    initialSupply: 1_000_000_000, // 1 Billion

    // Metadata URI (off-chain JSON with icon, description, etc.)
    // Update this with a real URI (e.g., Arweave/IPFS link) before mainnet
    metadataUri: "",

    // Network: "devnet" | "mainnet-beta" | "localhost"
    network: "devnet" as "devnet" | "mainnet-beta" | "localhost",

    // Wallet keypair file path
    walletPath: path.resolve(__dirname, "../keys/phantom-wallet.json"),

    // Output paths
    mintKeypairPath: path.resolve(__dirname, "../keys/osm-mint.json"),
    tokenInfoPath: path.resolve(__dirname, "../keys/osm-token-info.json"),
};
// ────────────────────────────────────────────────────────────

function getConnection(network: string): Connection {
    if (network === "localhost") {
        return new Connection("http://localhost:8899", "confirmed");
    }
    return new Connection(clusterApiUrl(network as any), "confirmed");
}

function loadWallet(walletPath: string): Keypair {
    if (!fs.existsSync(walletPath)) {
        console.error("❌ Wallet not found:", walletPath);
        console.error("   Generate one with: solana-keygen new --outfile <path>");
        process.exit(1);
    }
    return Keypair.fromSecretKey(
        Uint8Array.from(JSON.parse(fs.readFileSync(walletPath, "utf-8")))
    );
}

async function main() {
    console.log("============================================================");
    console.log("  OSM (Open Sesame) Token Creator");
    console.log(`  Network: ${CONFIG.network}`);
    console.log("============================================================\n");

    // ── Step 1: Connect & Load Wallet ───────────────────────
    const connection = getConnection(CONFIG.network);
    console.log(`✅ Connected to Solana (${CONFIG.network})`);

    const wallet = loadWallet(CONFIG.walletPath);
    console.log(`✅ Wallet: ${wallet.publicKey.toBase58()}`);

    const balance = await connection.getBalance(wallet.publicKey);
    const solBalance = balance / LAMPORTS_PER_SOL;
    console.log(`✅ Balance: ${solBalance} SOL`);

    if (solBalance < 0.5) {
        console.error("\n❌ Need at least 0.5 SOL. Get some from:");
        console.error("   https://faucet.solana.com");
        console.error(`   Address: ${wallet.publicKey.toBase58()}`);
        process.exit(1);
    }

    // ── Step 2: Create Token Mint ───────────────────────────
    console.log("\n─── Step 1/4: Creating Token Mint ─────────────────────────");
    const mintKeypair = Keypair.generate();

    const mint = await createMint(
        connection,
        wallet,                 // payer
        wallet.publicKey,       // mint authority
        wallet.publicKey,       // freeze authority (for sanctions)
        CONFIG.decimals,        // decimals
        mintKeypair             // mint keypair
    );

    console.log(`✅ Mint created: ${mint.toBase58()}`);

    // Save mint keypair
    fs.writeFileSync(
        CONFIG.mintKeypairPath,
        JSON.stringify(Array.from(mintKeypair.secretKey))
    );

    // ── Step 3: Create Treasury Account ─────────────────────
    console.log("\n─── Step 2/4: Creating Treasury Account ───────────────────");
    const treasury = await getOrCreateAssociatedTokenAccount(
        connection,
        wallet,                 // payer
        mint,                   // mint
        wallet.publicKey        // owner
    );
    console.log(`✅ Treasury: ${treasury.address.toBase58()}`);

    // ── Step 4: Mint Initial Supply ─────────────────────────
    console.log("\n─── Step 3/4: Minting Initial Supply ──────────────────────");
    const rawSupply = BigInt(CONFIG.initialSupply) * BigInt(10 ** CONFIG.decimals);

    const mintTxSig = await mintTo(
        connection,
        wallet,                 // payer
        mint,                   // mint
        treasury.address,       // destination
        wallet,                 // mint authority
        rawSupply               // amount (with decimals)
    );

    const mintInfo = await getMint(connection, mint);
    const totalSupply = Number(mintInfo.supply) / 10 ** CONFIG.decimals;
    console.log(`✅ Minted: ${totalSupply.toLocaleString()} ${CONFIG.symbol}`);
    console.log(`   Tx: ${mintTxSig}`);

    // ── Step 5: Add Metaplex Metadata ───────────────────────
    console.log("\n─── Step 4/4: Adding Metadata ─────────────────────────────");
    const walletSecretKey = Uint8Array.from(
        JSON.parse(fs.readFileSync(CONFIG.walletPath, "utf-8"))
    );

    const umi = createUmi(
        CONFIG.network === "localhost"
            ? "http://localhost:8899"
            : clusterApiUrl(CONFIG.network as any)
    );
    const umiKeypair = umi.eddsa.createKeypairFromSecretKey(walletSecretKey);
    const signer = createSignerFromKeypair(umi, umiKeypair);
    umi.use(signerIdentity(signer));

    const mintPublicKey = publicKey(mint.toBase58());
    const metadataPda = findMetadataPda(umi, { mint: mintPublicKey });

    await createMetadataAccountV3(umi, {
        metadata: metadataPda,
        mint: mintPublicKey,
        mintAuthority: signer,
        payer: signer,
        updateAuthority: umiKeypair.publicKey,
        data: {
            name: CONFIG.name,
            symbol: CONFIG.symbol,
            uri: CONFIG.metadataUri,
            sellerFeeBasisPoints: 0,
            creators: null,
            collection: null,
            uses: null,
        },
        isMutable: true,
        collectionDetails: null,
    }).sendAndConfirm(umi);

    console.log(`✅ Metadata added: ${CONFIG.name} (${CONFIG.symbol})`);

    // ── Save Token Info ─────────────────────────────────────
    const tokenInfo = {
        name: CONFIG.name,
        symbol: CONFIG.symbol,
        decimals: CONFIG.decimals,
        mintAddress: mint.toBase58(),
        treasuryAccount: treasury.address.toBase58(),
        initialSupply: CONFIG.initialSupply,
        mintAuthority: wallet.publicKey.toBase58(),
        freezeAuthority: wallet.publicKey.toBase58(),
        updateAuthority: wallet.publicKey.toBase58(),
        metadataPda: metadataPda[0].toString(),
        network: CONFIG.network,
        createdAt: new Date().toISOString(),
    };

    fs.writeFileSync(CONFIG.tokenInfoPath, JSON.stringify(tokenInfo, null, 2));

    // ── Summary ─────────────────────────────────────────────
    const explorerBase = CONFIG.network === "localhost"
        ? "http://localhost:8899"
        : `https://explorer.solana.com/address/${mint.toBase58()}?cluster=${CONFIG.network}`;

    console.log("\n============================================================");
    console.log("  🎉 OSM TOKEN CREATED SUCCESSFULLY!");
    console.log("============================================================");
    console.log(`  Name:             ${CONFIG.name}`);
    console.log(`  Symbol:           ${CONFIG.symbol}`);
    console.log(`  Decimals:         ${CONFIG.decimals}`);
    console.log(`  Supply:           ${totalSupply.toLocaleString()} ${CONFIG.symbol}`);
    console.log(`  Mint:             ${mint.toBase58()}`);
    console.log(`  Treasury:         ${treasury.address.toBase58()}`);
    console.log(`  Mint Authority:   ${wallet.publicKey.toBase58()}`);
    console.log(`  Freeze Authority: ${wallet.publicKey.toBase58()}`);
    console.log(`  Network:          ${CONFIG.network}`);
    console.log(`  Explorer:         ${explorerBase}`);
    console.log("============================================================");
    console.log(`  Token info saved: keys/osm-token-info.json`);
    console.log("============================================================\n");
}

main().catch((err) => {
    console.error("❌ Error:", err);
    process.exit(1);
});
