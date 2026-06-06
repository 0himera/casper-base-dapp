const fs = require("fs");
const path = require("path");
const { CasperClient, Contracts, Keys, RuntimeArgs } = require("casper-js-sdk");

// RPC нода для Casper Testnet (официальная публичная нода)
const NODE_URL = "https://node.testnet.casper.network/rpc"; 
const CHAIN_NAME = "casper-test";

// Путь к файлам ключей
const KEYS_DIR = path.join(__dirname, "keys");
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, "secret_key.pem");
const PUBLIC_KEY_PATH = path.join(KEYS_DIR, "public_key.pem");

// Путь к скомпилированному WASM смарт-контракта
const WASM_PATH = path.join(
  __dirname,
  "counter",
  "contract-v1",
  "target",
  "wasm32-unknown-unknown",
  "release",
  "counter-v1.wasm"
);

function getOrCreateKeyPair() {
  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR);
  }

  if (fs.existsSync(PRIVATE_KEY_PATH)) {
    console.log("🔑 Загрузка существующего ключа из:", PRIVATE_KEY_PATH);
    try {
      return Keys.Ed25519.loadKeyPairFromPrivateFile(PRIVATE_KEY_PATH);
    } catch (e) {
      try {
        return Keys.Secp256K1.loadKeyPairFromPrivateFile(PRIVATE_KEY_PATH);
      } catch (err) {
        throw new Error("Не удалось загрузить ключ. Неверный формат Ed25519 или Secp256K1: " + err.message);
      }
    }
  }

  console.log("🆕 Генерация нового Ed25519 ключа...");
  const keyPair = Keys.Ed25519.new();
  
  // Сохраняем ключи
  fs.writeFileSync(PRIVATE_KEY_PATH, keyPair.exportPrivateKeyInPem());
  fs.writeFileSync(PUBLIC_KEY_PATH, keyPair.exportPublicKeyInPem());
  
  console.log("💾 Ключи успешно сохранены в папку /keys!");
  console.log("📜 Адрес вашего аккаунта (Public Key Hex):", keyPair.publicKey.toHex());
  console.log("👉 Получите тестовые CSPR на кране: https://testnet.cspr.live/faucet");
  
  return keyPair;
}

async function main() {
  // 1. Получаем/создаем ключи
  const keyPair = getOrCreateKeyPair();
  const publicKeyHex = keyPair.publicKey.toHex();
  console.log(`👤 Аккаунт: ${publicKeyHex}`);

  // 2. Инициализируем клиент Casper
  const casperClient = new CasperClient(NODE_URL);
  
  // Проверяем баланс аккаунта
  try {
    const balance = await casperClient.balanceOfByPublicKey(keyPair.publicKey);
    console.log(`💰 Баланс аккаунта: ${balance.toString()} Motes (${(balance / 1e9).toFixed(2)} CSPR)`);
  } catch (err) {
    console.log("⚠️ Не удалось получить баланс (возможно, аккаунт еще не профинансирован через кран).");
    console.log("Для развертывания контракта требуются токены CSPR. Перейдите на https://testnet.cspr.live/faucet");
    if (!process.argv.includes("--force")) {
      console.log("\nДля продолжения с симуляцией запустите скрипт с флагом --force или веб-приложение.");
      return;
    }
  }

  // 3. Читаем WASM файл контракта
  if (!fs.existsSync(WASM_PATH)) {
    console.error(`❌ Ошибка: WASM файл контракта не найден по пути: ${WASM_PATH}`);
    console.error("Сначала скомпилируйте контракт командой: make build-contract");
    return;
  }
  
  console.log("📖 Чтение WASM файла контракта...");
  const contractWasm = new Uint8Array(fs.readFileSync(WASM_PATH).buffer);

  // 4. Подготавливаем параметры для деплоя
  const contract = new Contracts.Contract(casperClient);
  
  console.log("🚀 Создание транзакции развертывания (Deploy)...");
  
  const deploy = contract.install(
    contractWasm,
    RuntimeArgs.fromMap({}),
    "150000000000", // Платеж за газ: 150 CSPR (для установки контракта требуется с запасом)
    keyPair.publicKey,
    CHAIN_NAME,
    [keyPair] // Подписываем транзакцию
  );

  // 5. Отправляем деплой в сеть
  console.log("📤 Отправка транзакции в Casper Testnet...");
  const deployHash = await casperClient.putDeploy(deploy);
  console.log(`✅ Транзакция успешно отправлена! Hash: ${deployHash}`);
  console.log(`🔗 Отслеживать транзакцию: https://testnet.cspr.live/deploy/${deployHash}`);
  
  console.log("⏳ Ожидание подтверждения блока (обычно занимает около 1-2 минут)...");
  let isDone = false;
  while (!isDone) {
    try {
      const [_, deployResult] = await casperClient.getDeploy(deployHash);
      
      // Обрабатываем структуру Casper 2.0 (execution_info)
      if (deployResult.execution_info) {
        const execResult = deployResult.execution_info.execution_result;
        const resultValue = execResult.Version2 || execResult.Version1 || execResult;
        
        if (resultValue.error_message === null || resultValue.error_message === undefined) {
          console.log("\n🎉 Контракт успешно развернут в сети!");
          
          // Пробуем найти хэш контракта в эффектах выполнения
          let contractHash = "";
          if (resultValue.effects) {
            for (const effect of resultValue.effects) {
              if (effect.kind && effect.kind.AddKeys) {
                for (const keyObj of effect.kind.AddKeys) {
                  if (keyObj.name === "counter") {
                    contractHash = keyObj.key;
                    break;
                  }
                }
              }
            }
          }
          if (contractHash) {
            console.log(`📜 Хэш вашего контракта: ${contractHash}`);
          } else {
            console.log(`📜 Контракт сохранен в Named Keys вашего аккаунта под именем "counter".`);
          }
        } else {
          console.error("❌ Ошибка выполнения контракта:", resultValue.error_message);
        }
        isDone = true;
      }
      // Резервная обработка структуры Casper 1.0 (execution_results)
      else if (deployResult.execution_results && deployResult.execution_results.length > 0) {
        const result = deployResult.execution_results[0].result;
        if (result.Success) {
          console.log("\n🎉 Контракт успешно развернут в сети!");
          console.log(`📜 Контракт сохранен в Named Keys вашего аккаунта под именем "counter".`);
        } else {
          console.error("❌ Ошибка выполнения контракта:", result.Failure.error_message);
        }
        isDone = true;
      }
    } catch (e) {
      // Игнорируем ошибки, пока транзакция не попала в блок
    }
    if (!isDone) {
      process.stdout.write(".");
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

main().catch((err) => {
  console.error("❌ Ошибка:", err.message);
});
