import Valkey from 'iovalkey';
import dotenv from 'dotenv';

dotenv.config();

const valkeyUrl = process.env.VALKEY_URL || 'redis://127.0.0.1:6379';
let valkey;
let isEmulator = false;

const emulatedStore = new Map();

function enableEmulator() {
  if (isEmulator) return;
  console.log('⚠️ Valkey not active. Running on local in-memory lock emulator.');
  isEmulator = true;
  valkey = {
    set: async (key, val, mode1, ms, mode2) => {
      if (mode1 === 'PX' && mode2 === 'NX') {
        if (emulatedStore.has(key)) {
          const lockObj = emulatedStore.get(key);
          if (Date.now() < lockObj.expiry) {
            return null; // Lock already held
          }
        }
        emulatedStore.set(key, { value: val, expiry: Date.now() + ms });
        return 'OK';
      }
      emulatedStore.set(key, { value: val, expiry: Infinity });
      return 'OK';
    },
    del: async (key) => {
      emulatedStore.delete(key);
      return 1;
    },
    eval: async (script, numKeys, key, token) => {
      if (emulatedStore.has(key)) {
        const val = emulatedStore.get(key);
        if (val.value === token) {
          emulatedStore.delete(key);
          return 1;
        }
      }
      return 0;
    }
  };
}

try {
  console.log(`Connecting to Valkey at ${valkeyUrl}...`);
  valkey = new Valkey(valkeyUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy(times) {
      if (times > 1) {
        enableEmulator();
        return null; // Stop retrying
      }
      return 500;
    }
  });
  valkey.on('error', (err) => {
    console.warn('Valkey Connection Error:', err.message);
    enableEmulator();
  });
} catch (e) {
  console.warn('Valkey Initialization Failed:', e.message);
  enableEmulator();
}

/**
 * Acquires a distributed lock on a key using Valkey.
 * @param {string} lockKey 
 * @param {string} token unique identifier for the lock owner
 * @param {number} ttlMs expiration of the lock in milliseconds
 * @param {number} maxRetries number of retry attempts
 * @param {number} retryDelayMs delay between retries
 * @returns {Promise<boolean>} true if lock acquired successfully
 */
export async function acquireLock(lockKey, token, ttlMs = 5000, maxRetries = 3, retryDelayMs = 100) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const result = await valkey.set(lockKey, token, 'PX', ttlMs, 'NX');
      if (result === 'OK') {
        return true;
      }
    } catch (err) {
      console.warn('Lock acquisition error:', err.message);
    }
    if (i < maxRetries - 1) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  return false;
}

/**
 * Releases a distributed lock using Lua script to guarantee atomicity.
 * @param {string} lockKey 
 * @param {string} token unique identifier for the lock owner
 * @returns {Promise<boolean>} true if lock released successfully
 */
export async function releaseLock(lockKey, token) {
  const luaReleaseScript = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;
  try {
    const result = await valkey.eval(luaReleaseScript, 1, lockKey, token);
    return Number(result) === 1;
  } catch (err) {
    console.warn('Valkey Lua release failed, falling back to delete:', err.message);
    try {
      await valkey.del(lockKey);
      return true;
    } catch (e) {
      return false;
    }
  }
}

export { valkey };
