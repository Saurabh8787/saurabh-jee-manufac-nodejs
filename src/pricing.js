const https = require("https");
const pRetry = require("p-retry");

const MARKUP = 1.1;
const TAX_RATE = 0.2;

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 200;
const MAX_DELAY_MS = 2000;
const TIMEOUT_MS = 1500;


function fetchRandomNumber() {
  return new Promise((resolve, reject) => {
    const req = https.get(
      "https://www.randomnumberapi.com/api/v1.0/random?min=0&max=100&count=1",
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            resolve(json[0]);
          } catch (e) {
            const err = new Error("Failed to parse random number response");
            err.statusCode = 500;
            reject(err);
          }
        });
      }
    );

    req.setTimeout(TIMEOUT_MS, () => {
      req.destroy();
      const err = new Error("Pricing service timeout");
      err.name = "AbortError";
      reject(err);
    });

    req.on("error", (e) => {
      const err = new Error(`Request failed: ${e.message}`);
      err.statusCode = 503;
      reject(err);
    });
  });
}


async function pricingCheck() {
  const randomNumber = await fetchRandomNumber();

  console.log(`[pricing] random number: ${randomNumber}`);

  // Simulate latency
  await sleep(randomNumber / 10);

  if (randomNumber < 40) {
    const err = new Error(`Pricing service failure (random=${randomNumber} < 40)`);
    err.statusCode = 503;
    throw err;
  }

  return { markup: MARKUP, taxRate: TAX_RATE };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetriable(err) {
  if (err.name === "AbortError") return true; // timeout
  const code = err.statusCode;
  if (code === 429) return true;
  if (code >= 500 && code < 600) return true;
  return false;
}

async function getFinalPrice(baseCost) {
  const run = async () => {
    try {
      return await pricingCheck();
    } catch (err) {
      if (!isRetriable(err)) {
        throw new pRetry.AbortError(err.message);
      }
      throw err;
    }
  };

  const { markup, taxRate } = await pRetry(run, {
    retries: MAX_RETRIES,
    onFailedAttempt: (err) => {
      console.warn(
        `[pricing] attempt ${err.attemptNumber} failed, ${err.retriesLeft} retries left: ${err.message}`
      );
    },
    minTimeout: BASE_DELAY_MS,
    maxTimeout: MAX_DELAY_MS,
    randomize: true,
    factor: 2,
  });

  const price = parseFloat(baseCost) * markup * (1 + taxRate);
  return parseFloat(price.toFixed(2));
}

module.exports = { getFinalPrice };