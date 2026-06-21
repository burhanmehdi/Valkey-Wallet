import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { acquireLock, releaseLock } from './valkey.js';
import { analyzeTransaction } from './breeth.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

// Database Connection & Emulation Fallback Setup
let prisma;
let dbEmulatorActive = false;

const mockUsers = new Map();
const mockWallets = new Map();
const mockTransactions = new Map();
const mockBudgets = new Map();

function createDbEmulator() {
  return {
    $connect: async () => {},
    $disconnect: async () => {},
    $transaction: async (fn) => {
      return await fn(prisma);
    },
    user: {
      findUnique: async ({ where }) => {
        if (where.email) {
          return Array.from(mockUsers.values()).find(u => u.email === where.email) || null;
        }
        return mockUsers.get(where.id) || null;
      },
      findMany: async (args) => {
        const users = Array.from(mockUsers.values());
        if (args && args.include && args.include.wallet) {
          return users.map(u => ({
            ...u,
            wallet: mockWallets.get(u.id) || null
          }));
        }
        return users;
      },
      create: async ({ data }) => {
        const newUser = {
          id: data.id || crypto.randomUUID(),
          name: data.name,
          email: data.email,
        };
        mockUsers.set(newUser.id, newUser);
        if (data.wallet && data.wallet.create) {
          const walletData = data.wallet.create;
          const newWallet = {
            id: crypto.randomUUID(),
            userId: newUser.id,
            balance: walletData.balance,
            updatedAt: new Date()
          };
          mockWallets.set(newUser.id, newWallet);
        }
        return newUser;
      }
    },
    wallet: {
      findUnique: async ({ where }) => {
        return mockWallets.get(where.userId) || null;
      },
      update: async ({ where, data }) => {
        const wallet = mockWallets.get(where.userId);
        if (!wallet) throw new Error('Wallet not found');
        if (data.balance) {
          wallet.balance = data.balance;
        }
        wallet.updatedAt = new Date();
        mockWallets.set(where.userId, wallet);
        return wallet;
      }
    },
    transaction: {
      findMany: async ({ where, orderBy }) => {
        let list = Array.from(mockTransactions.values());
        if (where && where.userId) {
          list = list.filter(t => t.userId === where.userId);
        }
        if (orderBy && orderBy.createdAt === 'desc') {
          list.sort((a, b) => b.createdAt - a.createdAt);
        }
        return list;
      },
      create: async ({ data }) => {
        const newTx = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date()
        };
        mockTransactions.set(newTx.id, newTx);
        return newTx;
      }
    },
    budget: {
      findMany: async ({ where }) => {
        let list = Array.from(mockBudgets.values());
        if (where && where.userId) {
          list = list.filter(b => b.userId === where.userId);
        }
        return list;
      },
      upsert: async ({ where, update, create }) => {
        const key = `${where.userId_category_month.userId}_${where.userId_category_month.category}_${where.userId_category_month.month}`;
        let budget = mockBudgets.get(key);
        if (budget) {
          if (update.spent && update.spent.increment) {
            budget.spent = Number(budget.spent) + Number(update.spent.increment);
          } else if (update.spent) {
            budget.spent = update.spent;
          }
          if (update.limit) {
            budget.limit = update.limit;
          }
        } else {
          budget = {
            id: crypto.randomUUID(),
            userId: create.userId,
            category: create.category,
            limit: create.limit,
            spent: create.spent || 0.00,
            month: create.month
          };
        }
        mockBudgets.set(key, budget);
        return budget;
      }
    }
  };
}

try {
  prisma = new PrismaClient();
  await prisma.$connect();
  console.log('✅ Connected to PostgreSQL via Prisma client.');
} catch (err) {
  console.warn('⚠️ PostgreSQL database connection failed via Prisma:', err.message);
  dbEmulatorActive = true;
  prisma = createDbEmulator();
}

// Pre-populate multiple default demo users, balances, and budgets matching mockup
async function populateDemoData() {
  try {
    const larsEmail = 'lars.thorne@bank.com';
    const aliceEmail = 'alice.vestergaard@bank.com';

    let lars = await prisma.user.findUnique({ where: { email: larsEmail } });
    if (!lars) {
      lars = await prisma.user.create({
        data: {
          name: 'Lars Thorne',
          email: larsEmail,
          wallet: {
            create: {
              balance: 1250.75
            }
          }
        }
      });
      console.log('✅ Created Scandinavian Demo User: Lars Thorne');
    }

    let alice = await prisma.user.findUnique({ where: { email: aliceEmail } });
    if (!alice) {
      alice = await prisma.user.create({
        data: {
          name: 'Alice Vestergaard',
          email: aliceEmail,
          wallet: {
            create: {
              balance: 500.00
            }
          }
        }
      });
      console.log('✅ Created Scandinavian Demo User: Alice Vestergaard');
    }

    // Seed budgets for Lars to get the exact percentages shown in mockup:
    // Groceries: limit 400, spent 260 (65%)
    // Transport: limit 150, spent 30 (20%)
    // Entertainment: limit 200, spent 30 (15%)
    // Shopping: limit 300, spent 60 (20%)
    const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
    const budgetsToSeed = [
      { category: 'Groceries', limit: 400.00, spent: 260.00 },
      { category: 'Transport', limit: 150.00, spent: 30.00 },
      { category: 'Entertainment', limit: 200.00, spent: 30.00 },
      { category: 'Shopping', limit: 300.00, spent: 60.00 }
    ];

    for (const b of budgetsToSeed) {
      await prisma.budget.upsert({
        where: {
          userId_category_month: {
            userId: lars.id,
            category: b.category,
            month: currentMonth
          }
        },
        update: {
          limit: b.limit,
          spent: b.spent
        },
        create: {
          userId: lars.id,
          category: b.category,
          limit: b.limit,
          spent: b.spent,
          month: currentMonth
        }
      });
    }

    // Seed default transactions for Lars Thorne to show tags list
    const transactionsCount = await prisma.transaction.findMany({ where: { userId: lars.id } });
    if (transactionsCount.length === 0) {
      const defaultTx = [
        { rawMerchant: 'TST*UBER RIDE SAN FRANCISCO', cleanMerchant: 'Uber Ride', amount: 15.00, category: 'Transport', intent: 'Essential', breethRiskScore: 0.02 },
        { rawMerchant: 'STARBUCKS COFFEE #2940', cleanMerchant: 'Coffee', amount: 5.50, category: 'Dining', intent: 'Discretionary', breethRiskScore: 0.05 },
        { rawMerchant: 'TST*UBER RIDE SAN FRANCISCO', cleanMerchant: 'Uber Ride', amount: 15.00, category: 'Transport', intent: 'Essential', breethRiskScore: 0.02 },
        { rawMerchant: 'TST*UBER RIDE SAN FRANCISCO', cleanMerchant: 'Uber Ride', amount: 15.00, category: 'Transport', intent: 'Essential', breethRiskScore: 0.02 },
        { rawMerchant: 'STARBUCKS COFFEE #2940', cleanMerchant: 'Coffee', amount: 5.50, category: 'Dining', intent: 'Discretionary', breethRiskScore: 0.05 },
        { rawMerchant: 'STARBUCKS COFFEE #2940', cleanMerchant: 'Coffee', amount: 5.50, category: 'Dining', intent: 'Discretionary', breethRiskScore: 0.05 }
      ];

      for (const txData of defaultTx) {
        await prisma.transaction.create({
          data: {
            userId: lars.id,
            type: 'DEBIT',
            amount: txData.amount,
            rawMerchant: txData.rawMerchant,
            cleanMerchant: txData.cleanMerchant,
            category: txData.category,
            intent: txData.intent,
            breethRiskScore: txData.breethRiskScore,
            status: 'SETTLED'
          }
        });
      }
      console.log('✅ Seeded default mockup transactions for Lars Thorne');
    }

  } catch (err) {
    console.error('Error seeding demo data:', err.message);
  }
}

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    mode: dbEmulatorActive ? 'in-memory-simulation' : 'postgres-live',
    timestamp: new Date()
  });
});

// GET Users
app.get('/api/users', async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      include: { wallet: true }
    });
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE User
app.post('/api/users', async (req, res) => {
  const { name, email, balance } = req.body;
  if (!name || !email) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }
  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: 'Email already exists.' });
    }
    const user = await prisma.user.create({
      data: {
        name,
        email,
        wallet: {
          create: {
            balance: balance ? parseFloat(balance) : 1000.00
          }
        }
      }
    });
    res.status(201).json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET Dashboard data
app.get('/api/dashboard/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    const transactions = await prisma.transaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });
    const budgets = await prisma.budget.findMany({ where: { userId } });

    res.json({
      user,
      wallet,
      transactions,
      budgets,
      databaseMode: dbEmulatorActive ? 'in-memory-simulation' : 'postgres-live'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET Budgets
app.get('/api/budgets/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const budgets = await prisma.budget.findMany({ where: { userId } });
    res.json(budgets);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// SET Budget
app.post('/api/budgets', async (req, res) => {
  const { userId, category, limit, month } = req.body;
  if (!userId || !category || !limit || !month) {
    return res.status(400).json({ error: 'Missing budget details.' });
  }
  try {
    const budget = await prisma.budget.upsert({
      where: {
        userId_category_month: {
          userId,
          category,
          month
        }
      },
      update: {
        limit: parseFloat(limit)
      },
      create: {
        userId,
        category,
        limit: parseFloat(limit),
        spent: 0.00,
        month
      }
    });
    res.json(budget);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST Transaction / Transfer with Valkey Locking
app.post('/api/transactions', async (req, res) => {
  const { userId, type, amount, rawMerchant, category: categoryHint, recipientId } = req.body;
  const demoLock = req.query.demoLock === 'true';

  if (!userId || !type || !amount || !rawMerchant) {
    return res.status(400).json({ error: 'Missing transaction details.' });
  }

  const numericAmount = parseFloat(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'Invalid amount.' });
  }

  // Handle Transfer Logic
  if (recipientId) {
    if (userId === recipientId) {
      return res.status(400).json({ error: 'Cannot transfer money to yourself.' });
    }

    // 1. Double Locking in lexicographical order to prevent deadlocks
    const ids = [userId, recipientId].sort();
    const lockKeyA = `lock:wallet:${ids[0]}`;
    const lockKeyB = `lock:wallet:${ids[1]}`;
    const tokenA = `tx_A_${crypto.randomUUID()}`;
    const tokenB = `tx_B_${crypto.randomUUID()}`;

    console.log(`[Transfer Lock] Attempting lock A: ${lockKeyA}`);
    const lockAAcquired = await acquireLock(lockKeyA, tokenA, 4000, 3, 100);
    if (!lockAAcquired) {
      return res.status(409).json({ error: 'Sender concurrency lock active. Try again.' });
    }

    console.log(`[Transfer Lock] Attempting lock B: ${lockKeyB}`);
    const lockBAcquired = await acquireLock(lockKeyB, tokenB, 4000, 3, 100);
    if (!lockBAcquired) {
      await releaseLock(lockKeyA, tokenA);
      return res.status(409).json({ error: 'Recipient concurrency lock active. Try again.' });
    }

    try {
      if (demoLock) {
        console.log(`[Demo Transfer Delay] Holding lock active for 1.5s...`);
        await new Promise(r => setTimeout(r, 1500));
      }

      // Execute double-wallet transfer inside DB transaction
      const transferResult = await prisma.$transaction(async (tx) => {
        const senderWallet = await tx.wallet.findUnique({ where: { userId } });
        const recipientWallet = await tx.wallet.findUnique({ where: { userId: recipientId } });
        const sender = await tx.user.findUnique({ where: { id: userId } });
        const recipient = await tx.user.findUnique({ where: { id: recipientId } });

        if (!senderWallet || !recipientWallet) {
          throw new Error('One of the user wallets does not exist.');
        }

        const senderBalance = Number(senderWallet.balance);
        if (senderBalance < numericAmount) {
          // Log blocked transfer transaction
          const blockedTx = await tx.transaction.create({
            data: {
              userId,
              type: 'DEBIT',
              amount: numericAmount,
              rawMerchant: `Transfer to ${recipient.name}`,
              cleanMerchant: recipient.name,
              category: 'Transfer',
              intent: 'Discretionary',
              breethRiskScore: 0.01,
              status: 'BLOCKED'
            }
          });
          return { status: 'INSUFFICIENT_FUNDS', transaction: blockedTx };
        }

        // Perform balance updates
        await tx.wallet.update({
          where: { userId },
          data: { balance: senderBalance - numericAmount }
        });
        await tx.wallet.update({
          where: { userId: recipientId },
          data: { balance: Number(recipientWallet.balance) + numericAmount }
        });

        // Log transaction for sender
        const senderTx = await tx.transaction.create({
          data: {
            userId,
            type: 'DEBIT',
            amount: numericAmount,
            rawMerchant: `Transfer to ${recipient.name}`,
            cleanMerchant: recipient.name,
            category: 'Transfer',
            intent: 'Discretionary',
            breethRiskScore: 0.01,
            status: 'SETTLED'
          }
        });

        // Log transaction for recipient
        await tx.transaction.create({
          data: {
            userId: recipientId,
            type: 'CREDIT',
            amount: numericAmount,
            rawMerchant: `Transfer from ${sender.name}`,
            cleanMerchant: sender.name,
            category: 'Transfer',
            intent: 'Discretionary',
            breethRiskScore: 0.01,
            status: 'SETTLED'
          }
        });

        // Update budget for sender under 'Shopping' (or category if provided)
        const budgetCategory = categoryHint || 'Shopping';
        const currentMonth = new Date().toISOString().slice(0, 7);
        await tx.budget.upsert({
          where: {
            userId_category_month: {
              userId,
              category: budgetCategory,
              month: currentMonth
            }
          },
          update: {
            spent: { increment: numericAmount }
          },
          create: {
            userId,
            category: budgetCategory,
            limit: 200.00,
            spent: numericAmount,
            month: currentMonth
          }
        });

        return { status: 'SETTLED', transaction: senderTx };
      });

      if (transferResult.status === 'INSUFFICIENT_FUNDS') {
        return res.status(400).json({ 
          error: 'Insufficient funds.', 
          transaction: transferResult.transaction 
        });
      }

      return res.status(201).json(transferResult.transaction);

    } finally {
      console.log(`[Transfer Lock] Releasing locks`);
      await releaseLock(lockKeyB, tokenB);
      await releaseLock(lockKeyA, tokenA);
    }
  }

  // Standard Single Swipe Logic
  const lockKey = `lock:wallet:${userId}`;
  const lockToken = `tx_${crypto.randomUUID()}`;
  const ttlMs = demoLock ? 4000 : 3000;

  console.log(`[Swipe Lock] Attempting lock: ${lockKey}`);
  const lockAcquired = await acquireLock(lockKey, lockToken, ttlMs, 3, 100);
  if (!lockAcquired) {
    return res.status(409).json({ 
      error: 'Concurrency lock active. Double-spend prevention blocked this request.',
      status: 'BLOCKED_BY_LOCK'
    });
  }

  try {
    if (demoLock) {
      await new Promise(r => setTimeout(r, 1500));
    }

    const result = await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new Error('Wallet not found.');

      const currentBalance = Number(wallet.balance);
      const analysis = await analyzeTransaction(rawMerchant, numericAmount, categoryHint);

      if (type === 'DEBIT') {
        if (currentBalance < numericAmount) {
          const blockedTx = await tx.transaction.create({
            data: {
              userId,
              type,
              amount: numericAmount,
              rawMerchant,
              cleanMerchant: analysis.cleanMerchant,
              category: analysis.category,
              intent: analysis.intent,
              breethRiskScore: analysis.breethRiskScore,
              status: 'BLOCKED'
            }
          });
          return { status: 'INSUFFICIENT_FUNDS', transaction: blockedTx };
        }

        await tx.wallet.update({
          where: { userId },
          data: { balance: currentBalance - numericAmount }
        });

        const transaction = await tx.transaction.create({
          data: {
            userId,
            type,
            amount: numericAmount,
            rawMerchant,
            cleanMerchant: analysis.cleanMerchant,
            category: analysis.category,
            intent: analysis.intent,
            breethRiskScore: analysis.breethRiskScore,
            status: 'SETTLED'
          }
        });

        const currentMonth = new Date().toISOString().slice(0, 7);
        await tx.budget.upsert({
          where: {
            userId_category_month: {
              userId,
              category: analysis.category,
              month: currentMonth
            }
          },
          update: {
            spent: { increment: numericAmount }
          },
          create: {
            userId,
            category: analysis.category,
            limit: 200.00,
            spent: numericAmount,
            month: currentMonth
          }
        });

        return { status: 'SETTLED', transaction };
      } else {
        await tx.wallet.update({
          where: { userId },
          data: { balance: currentBalance + numericAmount }
        });

        const transaction = await tx.transaction.create({
          data: {
            userId,
            type,
            amount: numericAmount,
            rawMerchant,
            cleanMerchant: analysis.cleanMerchant,
            category: analysis.category,
            intent: analysis.intent,
            breethRiskScore: analysis.breethRiskScore,
            status: 'SETTLED'
          }
        });

        return { status: 'SETTLED', transaction };
      }
    });

    if (result.status === 'INSUFFICIENT_FUNDS') {
      return res.status(400).json({ 
        error: 'Insufficient funds.', 
        transaction: result.transaction 
      });
    }

    return res.status(201).json(result.transaction);

  } finally {
    await releaseLock(lockKey, lockToken);
  }
});

app.listen(PORT, async () => {
  console.log(`⚡ Server running on http://localhost:${PORT}`);
  await populateDemoData();
});
