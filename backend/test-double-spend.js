import axios from 'axios';

const BASE_URL = 'http://localhost:5000/api';

async function runTest() {
  console.log('🏁 Starting Valkey Double-Spend Prevention Test...');

  // 1. Get user list to select a user ID
  let users;
  try {
    const res = await axios.get(`${BASE_URL}/users`);
    users = res.data;
    if (users.length === 0) {
      console.error('No users found in database. Please make sure server is running and seeded.');
      process.exit(1);
    }
  } catch (err) {
    console.error('Could not connect to backend server. Is it running on port 5000? Error:', err.message);
    process.exit(1);
  }

  const demoUser = users[0];
  console.log(`👤 Using Demo User: ${demoUser.name} (ID: ${demoUser.id})`);
  console.log(`💰 Current Balance: $${demoUser.wallet?.balance || '1000'}`);

  // 2. Prepare concurrent transaction requests
  const transactionPayload = {
    userId: demoUser.id,
    type: 'DEBIT',
    amount: 150.00,
    rawMerchant: 'TST*CONCURRENT SWIPE INT',
    category: 'Groceries'
  };

  console.log('\n🚀 Triggering 2 concurrent transactions at the SAME TIME...');
  console.log('👉 Trans 1: Debit $150 (demoLock=true, will hold the lock)');
  console.log('👉 Trans 2: Debit $150 (demoLock=false, fires immediately after Trans 1)');

  const req1 = axios.post(`${BASE_URL}/transactions?demoLock=true`, transactionPayload);
  
  // Wait a tiny moment (50ms) to ensure Trans 1 reaches the server first and acquires the lock
  await new Promise(resolve => setTimeout(resolve, 50));
  
  const req2 = axios.post(`${BASE_URL}/transactions`, transactionPayload);

  // 3. Await both responses
  try {
    const [res1, res2] = await Promise.allSettled([req1, req2]);

    console.log('\n📊 Concurrent transaction results:');

    if (res1.status === 'fulfilled') {
      console.log(`✅ Transaction 1 Succeeded! Status: ${res1.value.status}. Transaction ID: ${res1.value.data.id}`);
      console.log(`   Cleaned Merchant: ${res1.value.data.cleanMerchant}, Category: ${res1.value.data.category}, Risk: ${res1.value.data.breethRiskScore}`);
    } else {
      console.error(`❌ Transaction 1 Failed:`, res1.reason?.response?.data || res1.reason?.message);
    }

    if (res2.status === 'fulfilled') {
      console.log(`✅ Transaction 2 Succeeded! Status: ${res2.value.status}. Transaction ID: ${res2.value.data.id}`);
    } else {
      const errorData = res2.reason?.response?.data;
      const statusCode = res2.reason?.response?.status;
      if (statusCode === 409) {
        console.log(`🛡️  Transaction 2 BLOCKED as expected (Status Code ${statusCode})!`);
        console.log(`   Valkey Lock Message: "${errorData?.error}"`);
        console.log('   Double-spend prevented successfully!');
      } else {
        console.error(`❌ Transaction 2 Failed unexpectedly (Status ${statusCode}):`, errorData || res2.reason?.message);
      }
    }
  } catch (err) {
    console.error('Error executing Promise.all:', err.message);
  }
}

runTest();
