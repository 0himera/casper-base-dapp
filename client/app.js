import "./polyfills.js";
import { Buffer } from "buffer";
import { CasperClient, Contracts, Keys, RuntimeArgs } from "casper-js-sdk";


// DOM элементы
const btnGenerate = document.getElementById("btn-generate");
const btnImport = document.getElementById("btn-import");
const btnFaucet = document.getElementById("btn-faucet");
const btnGet = document.getElementById("btn-get");
const btnInc = document.getElementById("btn-inc");
const btnClearLogs = document.getElementById("btn-clear-logs");
const selectNetwork = document.getElementById("network-mode");
const inputContractHash = document.getElementById("contract-hash");

const txtAddress = document.getElementById("account-address");
const txtBalance = document.getElementById("account-balance");
const txtCounter = document.getElementById("counter-value");
const terminalLogs = document.getElementById("terminal-logs");

// URL публичной ноды (запросы проксируются сервером Vite для обхода CORS)
const TESTNET_NODE = "/rpc";

// Состояние приложения
let keyPair = null;
let networkMode = "sim"; // "sim" или "testnet"
let simCount = 0; // Имитируемое значение счетчика
let simBalance = 1000; // Имитируемый баланс в CSPR
let casperClient = null;

// Инициализация клиента Casper
function initCasperClient() {
  try {
    casperClient = new CasperClient(TESTNET_NODE);
  } catch (err) {
    addLog(`[ошибка] Не удалось подключиться к ноде: ${err.message}`, "error");
  }
}

// Запись логов в терминал
function addLog(text, type = "system") {
  const line = document.createElement("div");
  line.className = `log-line ${type}`;
  
  const time = new Date().toLocaleTimeString();
  line.innerText = `[${time}] ${text}`;
  
  terminalLogs.appendChild(line);
  terminalLogs.scrollTop = terminalLogs.scrollHeight;
}

// Сохранение и загрузка ключей из LocalStorage
function saveKeysToLocalStorage(keys) {
  if (keys) {
    localStorage.setItem("casper_private_pem", keys.exportPrivateKeyInPem());
    localStorage.setItem("casper_public_pem", keys.exportPublicKeyInPem());
  } else {
    localStorage.removeItem("casper_private_pem");
    localStorage.removeItem("casper_public_pem");
  }
}

function loadKeysFromLocalStorage() {
  const privatePem = localStorage.getItem("casper_private_pem");
  
  if (privatePem) {
    try {
      // Пробуем сначала распарсить как Ed25519
      try {
        const base64Key = Keys.Ed25519.readBase64WithPEM(privatePem);
        const pKey = Keys.Ed25519.parsePrivateKey(Buffer.from(base64Key));
        const pubKey = Keys.Ed25519.privateToPublicKey(pKey);
        return Keys.Ed25519.parseKeyPair(pubKey, pKey);
      } catch (e) {
        // Если не вышло, пробуем как Secp256K1
        const base64Key = Keys.Secp256K1.readBase64WithPEM(privatePem);
        const pKey = Keys.Secp256K1.parsePrivateKey(Buffer.from(base64Key));
        const pubKey = Keys.Secp256K1.privateToPublicKey(pKey);
        return Keys.Secp256K1.parseKeyPair(pubKey, pKey, "raw");
      }
    } catch (e) {
      addLog(`[ошибка] Не удалось восстановить ключи: ${e.message}`, "error");
    }
  }
  return null;
}

// Обновление элементов интерфейса
async function updateUI() {
  if (keyPair) {
    const pubHex = keyPair.publicKey.toHex();
    txtAddress.innerText = pubHex;
    txtAddress.title = pubHex;
    btnFaucet.disabled = false;
    btnInc.disabled = false;
  } else {
    txtAddress.innerText = "Нет ключа";
    btnFaucet.disabled = true;
    btnInc.disabled = true;
  }

  // Обновление баланса
  if (keyPair) {
    if (networkMode === "sim") {
      txtBalance.innerText = `${simBalance.toFixed(2)} CSPR (симулятор)`;
    } else {
      txtBalance.innerText = "Загрузка...";
      try {
        const balanceMotes = await customGetBalance(keyPair.publicKey);
        const balanceCspr = (Number(balanceMotes) / 1e9).toFixed(2);
        txtBalance.innerText = `${balanceCspr} CSPR`;
      } catch (err) {
        console.error("Failed to fetch balance:", err);
        txtBalance.innerText = "0.00 CSPR (не активен)";
      }
    }
  } else {
    txtBalance.innerText = "0.00 CSPR";
  }
}

// Кастомный метод получения баланса для обхода бага в SDK (Casper 2.0 block structure)
async function customGetBalance(pubKey) {
  const blockInfo = await casperClient.nodeClient.getLatestBlockInfo();
  let stateRootHash;
  if (blockInfo.block_with_signatures && blockInfo.block_with_signatures.block) {
    const block = blockInfo.block_with_signatures.block;
    stateRootHash = block.Version2 ? block.Version2.header.state_root_hash : block.Version1.header.state_root_hash;
  } else {
    stateRootHash = blockInfo.block.header.state_root_hash;
  }
  
  const accountHash = pubKey.toAccountHash();
  const accountHashHex = Buffer.from(accountHash).toString("hex");
  
  const uref = await casperClient.nodeClient.getAccountBalanceUrefByPublicKeyHash(
    stateRootHash,
    accountHashHex
  );
  
  if (!uref) return 0;
  
  const balance = await casperClient.nodeClient.getAccountBalance(stateRootHash, uref);
  return balance;
}

// Генерация ключей
function handleGenerateKeys() {
  try {
    addLog("Инициация генерации новой пары ключей Ed25519...", "info");
    keyPair = Keys.Ed25519.new();
    saveKeysToLocalStorage(keyPair);
    
    const address = keyPair.publicKey.toHex();
    addLog(`Сгенерирован публичный адрес: ${address}`, "success");
    addLog(`Account Hash: ${Buffer.from(keyPair.publicKey.toAccountHash()).toString("hex")}`, "info");
    
    if (networkMode === "sim") {
      addLog("Симулятор: На ваш баланс начислено 1000.00 тестовых CSPR.", "success");
      simBalance = 1000;
    } else {
      addLog("Для реальной сети скопируйте адрес и запросите средства из крана.", "info");
    }
    
    updateUI();
  } catch (err) {
    addLog(`[ошибка] Ошибка генерации: ${err.message}`, "error");
  }
}

// Переход на страницу крана
function handleFaucet() {
  if (keyPair) {
    const address = keyPair.publicKey.toHex();
    navigator.clipboard.writeText(address);
    addLog("Адрес скопирован в буфер обмена!", "success");
    addLog("Перенаправление на страницу крана Casper Testnet...", "info");
    window.open(`https://testnet.cspr.live/faucet?account=${address}`, "_blank");
  }
}

// Чтение значения счетчика
async function handleGetCount() {
  const hash = inputContractHash.value.trim();
  if (!hash.startsWith("hash-")) {
    addLog("[предупреждение] Хэш контракта должен начинаться с 'hash-'", "error");
    return;
  }

  addLog(`Чтение значения счётчика для контракта: ${hash}...`, "info");
  
  if (networkMode === "sim") {
    addLog(`[симулятор] Считано значение: ${simCount}`, "success");
    txtCounter.innerText = simCount;
  } else {
    try {
      txtCounter.innerText = "...";
      // 1. Получаем хэш последнего блока для актуального состояния сети
      const blockInfo = await casperClient.nodeClient.getLatestBlockInfo();
      
      // Обрабатываем структуру блоков Casper 2.0 и Casper 1.0
      let stateRootHash;
      if (blockInfo.block_with_signatures && blockInfo.block_with_signatures.block) {
        const block = blockInfo.block_with_signatures.block;
        stateRootHash = block.Version2 ? block.Version2.header.state_root_hash : block.Version1.header.state_root_hash;
      } else {
        stateRootHash = blockInfo.block.header.state_root_hash;
      }
      
      // 2. Делаем запрос к глобальному состоянию (наш контракт хранит данные под ключом "count")
      const result = await casperClient.nodeClient.getBlockState(
        stateRootHash,
        hash,
        ["count"] // Путь к значению
      );
      
      // Считываем значение
      let parsedValue;
      if (result.CLValue) {
        parsedValue = typeof result.CLValue.value === "function" 
          ? result.CLValue.value().toString() 
          : result.CLValue.data.toString();
      } else if (result.stored_value && result.stored_value.CLValue) {
        parsedValue = result.stored_value.CLValue.parsed;
      } else {
        throw new Error("Не удалось получить значение CLValue из ответа ноды");
      }
      addLog(`Значение счётчика успешно считано с Casper Testnet: ${parsedValue}`, "success");
      txtCounter.innerText = parsedValue;
    } catch (err) {
      addLog(`[ошибка] Не удалось считать контракт: ${err.message}`, "error");
      txtCounter.innerText = "Error";
    }
  }
}

// Инкремент счетчика
async function handleIncrement() {
  if (!keyPair) return;
  
  const hash = inputContractHash.value.trim();
  if (!hash.startsWith("hash-")) {
    addLog("[предупреждение] Хэш контракта должен начинаться с 'hash-'", "error");
    return;
  }

  addLog("Инициация транзакции инкремента счётчика...", "info");
  
  if (networkMode === "sim") {
    btnInc.disabled = true;
    
    // Имитируем подпись и сборку транзакции
    addLog("Сборка транзакции вызова 'counter_inc'...", "info");
    addLog(`Транзакция подписана приватным ключом: ${keyPair.publicKey.toHex().substring(0, 10)}...`, "info");
    addLog("Отправка деплоя в симулятор сети...", "info");
    
    const mockHash = Array.from({length: 64}, () => Math.floor(Math.random()*16).toString(16)).join("");
    addLog(`Транзакция принята! Хэш: dpl_${mockHash.substring(0, 10)}...`, "success");
    
    // Симулируем время блока
    let secondsLeft = 4;
    addLog(`Ожидание включения в блок (осталось ${secondsLeft}с)...`, "system");
    
    const interval = setInterval(() => {
      secondsLeft--;
      if (secondsLeft > 0) {
        addLog(`Ожидание включения в блок (осталось ${secondsLeft}с)...`, "system");
      } else {
        clearInterval(interval);
        simCount++;
        simBalance -= 1.5; // Списываем тестовую комиссию за газ
        addLog("🎉 Блок успешно закрыт!", "success");
        addLog(`Счётчик увеличен! Новое значение: ${simCount}`, "success");
        txtCounter.innerText = simCount;
        btnInc.disabled = false;
        updateUI();
      }
    }, 1000);
    
  } else {
    btnInc.disabled = true;
    try {
      // 1. Инициализируем объект контракта
      const contract = new Contracts.Contract(casperClient);
      contract.setContractHash(hash);
      
      addLog("Формирование и подпись deploy-пакета для вызова entry point 'counter_inc'...", "info");
      
      // 2. Формируем деплой вызова
      const deploy = contract.callEntrypoint(
        "counter_inc", // Имя функции в смарт-контракте
        RuntimeArgs.fromMap({}), // Параметры не требуются
        keyPair.publicKey,
        "casper-test", // Название тестовой сети
        "3000000000", // Комиссия за газ: 3 CSPR (3 * 10^9 Motes)
        [keyPair] // Подписываем транзакцию сгенерированным ключом
      );
      
      // 3. Отправляем в сеть
      addLog("Отправка подписанной транзакции в Testnet...", "info");
      const deployHash = await casperClient.putDeploy(deploy);
      addLog(`Деплой успешно отправлен! Хэш: ${deployHash}`, "success");
      addLog("Ожидание подтверждения блока (около 1-2 минут)...", "system");
      
      let checkAttempts = 0;
      const checkStatus = setInterval(async () => {
        checkAttempts++;
        try {
          const [_, deployResult] = await casperClient.getDeploy(deployHash);
          
          let isProcessed = false;
          let isSuccess = false;
          let errorMessage = "";

          // Поддержка Casper 2.0 (execution_info)
          if (deployResult.execution_info) {
            isProcessed = true;
            const execResult = deployResult.execution_info.execution_result;
            const resultValue = execResult.Version2 || execResult.Version1 || execResult;
            isSuccess = resultValue.error_message === null || resultValue.error_message === undefined;
            errorMessage = resultValue.error_message || "Unknown error";
          }
          // Поддержка Casper 1.0 (execution_results)
          else if (deployResult.execution_results && deployResult.execution_results.length > 0) {
            isProcessed = true;
            const result = deployResult.execution_results[0].result;
            isSuccess = result.Success !== undefined;
            errorMessage = result.Failure ? result.Failure.error_message : "Unknown error";
          }

          if (isProcessed) {
            clearInterval(checkStatus);
            if (isSuccess) {
              addLog("🎉 Транзакция успешно выполнена и сохранена на блокчейне!", "success");
              handleGetCount(); // Считываем обновленное значение
            } else {
              addLog(`❌ Ошибка выполнения транзакции: ${errorMessage}`, "error");
            }
            btnInc.disabled = false;
            updateUI();
          }
        } catch (e) {
          // Деплой еще не проиндексирован
        }
        
        if (checkAttempts > 30) { // Предел 2.5 минуты
          clearInterval(checkStatus);
          addLog("⚠️ Время ожидания транзакции истекло. Проверьте статус в эксплорере.", "error");
          btnInc.disabled = false;
        }
      }, 5000);
      
    } catch (err) {
      addLog(`[ошибка] Не удалось отправить транзакцию: ${err.message}`, "error");
      btnInc.disabled = false;
    }
  }
}

// Изменение режима сети
function handleNetworkChange() {
  networkMode = selectNetwork.value;
  addLog(`Режим сети переключен на: ${networkMode === "sim" ? "Локальный симулятор" : "Casper Testnet"}`, "system");
  updateUI();
}

// Очистка логов
function handleClearLogs() {
  terminalLogs.innerHTML = `<div class="log-line system">[system] Логи очищены. Текущий режим: ${networkMode === "sim" ? "Симулятор" : "Testnet"}.</div>`;
}

// Импорт приватного ключа PEM
function handleImportKey() {
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".pem";
  
  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const pemContent = event.target.result;
      try {
        console.log("=== PEM Key Import Debug ===");
        console.log("pemContent length:", pemContent.length);
        console.log("pemContent snippet:", pemContent.substring(0, 50));
        
        let kp;
        // Пробуем распарсить как Ed25519
        try {
          const base64Key = Keys.Ed25519.readBase64WithPEM(pemContent);
          console.log("Ed25519: readBase64WithPEM succeeded. Return type:", base64Key.constructor.name, "Length:", base64Key.length);
          const buf = Buffer.from(base64Key);
          console.log("Ed25519: Buffer.from type:", buf.constructor.name, "Length:", buf.length);
          
          const pKey = Keys.Ed25519.parsePrivateKey(buf);
          const pubKey = Keys.Ed25519.privateToPublicKey(pKey);
          kp = Keys.Ed25519.parseKeyPair(pubKey, pKey);
          addLog("Импортирован ключ Ed25519!", "success");
        } catch (err1) {
          console.warn("Ed25519 parsing failed:", err1.message);
          
          // Пробуем как Secp256K1
          try {
            const base64Key = Keys.Secp256K1.readBase64WithPEM(pemContent);
            console.log("Secp256K1: readBase64WithPEM succeeded. Return type:", base64Key.constructor.name, "Length:", base64Key.length);
            const buf = Buffer.from(base64Key);
            console.log("Secp256K1: Buffer.from type:", buf.constructor.name, "Length:", buf.length);
            
            const pKey = Keys.Secp256K1.parsePrivateKey(buf);
            console.log("Secp256K1: parsePrivateKey succeeded!");
            const pubKey = Keys.Secp256K1.privateToPublicKey(pKey);
            kp = Keys.Secp256K1.parseKeyPair(pubKey, pKey, "raw");
            addLog("Импортирован ключ Secp256K1!", "success");
          } catch (err2) {
            console.error("Secp256K1 parsing failed:", err2);
            throw err2;
          }
        }
        
        keyPair = kp;
        saveKeysToLocalStorage(keyPair);
        addLog(`Публичный адрес: ${keyPair.publicKey.toHex()}`, "success");
        
        if (networkMode === "sim") {
          addLog("Симулятор: На ваш баланс начислено 1000.00 тестовых CSPR.", "success");
          simBalance = 1000;
        }
        updateUI();
      } catch (err) {
        console.error("PEM Import Error:", err);
        addLog(`[ошибка] Не удалось распарсить PEM-файл: ${err.message}. Подробности в консоли браузера (F12).`, "error");
      }
    };
    reader.readAsText(file);
  };
  
  fileInput.click();
}

function runSelfTest() {
  addLog("--- Запуск диагностического теста парсинга ключа ---", "info");
  const testPem = `-----BEGIN EC PRIVATE KEY-----
MHQCAQEEIFhK9IQS8jYMJeinP6/a3I8EdkVNgpCNOQHdvZGXsauFoAcGBSuBBAAK
oUQDQgAEjIkF4c3Pkzk24E4AF4KVBuRnYuPr6KoI6A4zn7XHJHMOipQKQZx1GwKQ
miQm6gwkOvjYzfXwi3JgXv8uwm3ahQ==
-----END EC PRIVATE KEY-----`;
  try {
    const base64Key = Keys.Secp256K1.readBase64WithPEM(testPem);
    addLog(`Тест: readBase64WithPEM успешно. Длина: ${base64Key.length}, тип: ${base64Key.constructor.name}`, "success");
    
    const buf = Buffer.from(base64Key);
    addLog(`Тест: Buffer.from успешно. Длина: ${buf.length}, тип: ${buf.constructor.name}`, "success");
    addLog(`Тест: Buffer.isBuffer(buf) = ${Buffer.isBuffer(buf)}`, "info");
    
    const pKey = Keys.Secp256K1.parsePrivateKey(buf);
    addLog(`Тест: parsePrivateKey успешно. Длина: ${pKey.length}, тип: ${pKey.constructor.name}`, "success");
    
    const pubKey = Keys.Secp256K1.privateToPublicKey(pKey);
    const kp = Keys.Secp256K1.parseKeyPair(pubKey, pKey, "raw");
    addLog(`Тест: Ключ успешно распарсен! Адрес: ${kp.publicKey.toHex()}`, "success");
  } catch (err) {
    addLog(`Тест провален: ${err.message}`, "error");
    if (err.stack) {
      addLog(`Стек ошибки: ${err.stack.split("\n").slice(0, 3).join(" | ")}`, "error");
    }
  }
  addLog("--- Конец теста ---", "info");
}

// Инициализация событий
function init() {
  // Навешиваем слушатели
  btnGenerate.addEventListener("click", handleGenerateKeys);
  btnImport.addEventListener("click", handleImportKey);
  btnFaucet.addEventListener("click", handleFaucet);
  btnGet.addEventListener("click", handleGetCount);
  btnInc.addEventListener("click", handleIncrement);
  btnClearLogs.addEventListener("click", handleClearLogs);
  selectNetwork.addEventListener("change", handleNetworkChange);

  initCasperClient();

  // Запуск теста
  runSelfTest();

  // Загружаем сохраненный ключ, если есть
  keyPair = loadKeysFromLocalStorage();
  if (keyPair) {
    addLog(`Восстановлен сохраненный ключ: ${keyPair.publicKey.toHex()}`, "success");
  }
  
  updateUI();
}

// Запуск приложения
document.addEventListener("DOMContentLoaded", init);
