import axios from 'axios';

const BASE_URL = 'http://localhost:5000/api';

async function runTest() {
  console.log('🏁 Starting Concurrency Transfer Double-Spend Lock Test...');

  // 1. Get user list to select sender and recipient
  let users;
  try {
    const res = await axios.get(`${BASE_URL}/users`);
    users = res.data;
    if (users.length < 2) {
      console.error('Test requires at least two users. Seed database first.');
      process.exit(1);
    }
  } catch (err) {
    console.error('Could not connect to backend server. Is it running? Error:', err.message);
    process.exit(1);
  }

  const lars = users.find(u => u.name.includes('Lars'));
  const alice = users.find(u => u.name.includes('Alice'));

  if (!lars || !alice) {
    console.error('Could not find Lars Thorne or Alice Vestergaard in the user database.');
    process.exit(1);
  }

  console.log(`👤 Sender: ${lars.name} (Balance: $${lars.wallet?.balance})`);
  console.log(`👤 Recipient: ${alice.name} (Balance: $${alice.wallet?.balance})`);

  // 2. Prepare concurrent transfer payloads
  const transferPayload = {
    userId: lars.id,
    type: 'DEBIT',
    amount: 150.00,
    rawMerchant: `Transfer to ${alice.name}`,
    category: 'Shopping',
    recipientId: alice.id
  };

  console.log('\n🚀 Triggering 2 concurrent transfers at the SAME TIME...');
  console.log('👉 Transfer 1: Debit $150 (demoLock=true, holds lock)');
  console.log('👉 Transfer 2: Debit $150 (demoLock=false, fires immediately after)');

  const req1 = axios.post(`${BASE_URL}/transactions?demoLock=true`, transferPayload);
  
  // Wait a tiny moment (50ms) to ensure Transfer 1 reaches the server first and acquires the lock
  await new Promise(resolve => setTimeout(resolve, 50));
  
  const req2 = axios.post(`${BASE_URL}/transactions`, transferPayload);

  // 3. Await both responses
  try {
    const [res1, res2] = await Promise.allSettled([req1, req2]);

    console.log('\n📊 Concurrency transfer results:');

    if (res1.status === 'fulfilled') {
      console.log(`✅ Transfer 1 Succeeded! Status: ${res1.value.status}. Transaction ID: ${res1.value.data.id}`);
      console.log(`   Cleaned Merchant: ${res1.value.data.cleanMerchant}, Category: ${res1.value.data.category}`);
    } else {
      console.error(`❌ Transfer 1 Failed:`, res1.reason?.response?.data || res1.reason?.message);
    }

    if (res2.status === 'fulfilled') {
      console.log(`✅ Transfer 2 Succeeded! Status: ${res2.value.status}. Transaction ID: ${res2.value.data.id}`);
    } else {
      const errorData = res2.reason?.response?.data;
      const statusCode = res2.reason?.response?.status;
      if (statusCode === 409) {
        console.log(`🛡️  Transfer 2 BLOCKED as expected (Status Code ${statusCode})!`);
        console.log(`   Valkey Lock Message: "${errorData?.error}"`);
        console.log('   Double-spend prevented successfully!');
      } else {
        console.error(`❌ Transfer 2 Failed unexpectedly (Status ${statusCode}):`, errorData || res2.reason?.message);
      }
    }
  } catch (err) {
    console.error('Error executing Promise.all:', err.message);
  }
}

runTest();
