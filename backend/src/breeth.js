import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const BREETH_BASE_URL = 'https://api.thebreeth.com/v1';

// Pre-defined rules for transaction cleaning and analysis
const MERCHANT_RULES = [
  { pattern: /uber/i, clean: 'Uber', category: 'Transport', intent: 'Essential', riskBase: 0.02 },
  { pattern: /lyft/i, clean: 'Lyft', category: 'Transport', intent: 'Essential', riskBase: 0.02 },
  { pattern: /starbucks/i, clean: 'Starbucks', category: 'Dining', intent: 'Discretionary', riskBase: 0.05 },
  { pattern: /mcdonald/i, clean: "McDonald's", category: 'Dining', intent: 'Discretionary', riskBase: 0.05 },
  { pattern: /walmart/i, clean: 'Walmart', category: 'Groceries', intent: 'Essential', riskBase: 0.01 },
  { pattern: /target/i, clean: 'Target', category: 'Shopping', intent: 'Discretionary', riskBase: 0.04 },
  { pattern: /amazon/i, clean: 'Amazon', category: 'Shopping', intent: 'Discretionary', riskBase: 0.08 },
  { pattern: /netflix/i, clean: 'Netflix', category: 'Entertainment', intent: 'Discretionary', riskBase: 0.01 },
  { pattern: /spotify/i, clean: 'Spotify', category: 'Entertainment', intent: 'Discretionary', riskBase: 0.01 },
  { pattern: /steam/i, clean: 'Steam Games', category: 'Entertainment', intent: 'Discretionary', riskBase: 0.15 },
  { pattern: /chevron/i, clean: 'Chevron', category: 'Utilities', intent: 'Essential', riskBase: 0.01 },
  { pattern: /shell/i, clean: 'Shell Gas', category: 'Utilities', intent: 'Essential', riskBase: 0.01 }
];

/**
 * Normalizes, categorizes and performs cognitive intent analysis using Breeth AI.
 * Falls back to local heuristics if Breeth AI API is unavailable.
 * 
 * @param {string} rawMerchant 
 * @param {number} amount 
 * @param {string} categoryHint 
 * @returns {Promise<{cleanMerchant: string, category: string, intent: string, breethRiskScore: number}>}
 */
export async function analyzeTransaction(rawMerchant, amount, categoryHint = '') {
  const apiKey = process.env.BREETH_API_KEY;
  const numericAmount = parseFloat(amount);
  
  // 1. Local parsing heuristics (always runs as core logic & fallback)
  let cleanMerchant = rawMerchant;
  let category = categoryHint || 'Other';
  let intent = 'Discretionary';
  let riskScore = 0.05; // default low risk

  // Clean raw merchant using patterns
  let ruleFound = false;
  for (const rule of MERCHANT_RULES) {
    if (rule.pattern.test(rawMerchant)) {
      cleanMerchant = rule.clean;
      if (!categoryHint) {
        category = rule.category;
      }
      intent = rule.intent;
      riskScore = rule.riskBase;
      ruleFound = true;
      break;
    }
  }

  if (!ruleFound) {
    // Clean rawMerchant from typical uppercase codes and prefixes
    cleanMerchant = rawMerchant
      .replace(/TST\*/g, '')
      .replace(/INC\b/gi, '')
      .replace(/LTD\b/gi, '')
      .replace(/#\d+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    // Capitalize properly
    if (cleanMerchant) {
      cleanMerchant = cleanMerchant.split(' ')
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
    } else {
      cleanMerchant = rawMerchant;
    }
      
    // Guess category intent
    const lowerCat = category.toLowerCase();
    if (['transport', 'rent', 'utilities', 'groceries', 'insurance', 'healthcare', 'medical'].some(x => lowerCat.includes(x))) {
      intent = 'Essential';
    }
  }

  // Adjust risk based on volume or name
  if (numericAmount > 1000) {
    riskScore = Math.min(0.95, riskScore + 0.40);
  } else if (numericAmount > 200) {
    riskScore = Math.min(0.80, riskScore + 0.15);
  }

  if (/suspicious|hack|unknown|fraud|temp/i.test(rawMerchant)) {
    riskScore = 0.85;
  }

  riskScore = Math.round(riskScore * 100) / 100;

  // 2. Call Breeth AI API v1 Episodes endpoint
  if (apiKey) {
    try {
      console.log(`Sending episode to Breeth AI: "${rawMerchant}" -> "${cleanMerchant}"`);
      const proseContent = `Transaction recorded: User spent $${numericAmount.toFixed(2)} at "${cleanMerchant}" (raw merchant name: "${rawMerchant}"). Category classified: ${category}. Intent type: ${intent}. Risk rating: ${riskScore}.`;
      
      const response = await axios.post(
        `${BREETH_BASE_URL}/episodes`,
        {
          content: proseContent,
          extract_intent: true
        },
        {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          timeout: 4000
        }
      );
      
      console.log('Breeth AI registered memory episode successfully:', response.data);
    } catch (err) {
      console.warn('Breeth AI API call failed. Using rule-based fallback values. Error:', err.message);
    }
  } else {
    console.log('No BREETH_API_KEY found. Running offline transaction classification.');
  }

  return {
    cleanMerchant,
    category,
    intent,
    breethRiskScore: riskScore
  };
}
