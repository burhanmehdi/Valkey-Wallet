import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  LayoutDashboard, 
  Send as SendIcon, 
  Download, 
  History, 
  Settings, 
  Bell, 
  Car, 
  Coffee, 
  ShoppingBag, 
  Utensils, 
  Lightbulb, 
  User, 
  RefreshCw, 
  Lock,
  Wallet,
  Smartphone,
  Sun,
  Moon,
  FileText
} from 'lucide-react';

const API_BASE = 'http://localhost:5000/api';

function App() {
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  
  // Theme state
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('darkMode');
    if (saved !== null) return saved === 'true';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // Dashboard / State hooks
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [dbMode, setDbMode] = useState('in-memory-simulation');
  const [loading, setLoading] = useState(true);

  // Send Money view states
  const [recipient, setRecipient] = useState('');
  const [sendAmount, setSendAmount] = useState('120');
  const [sendCategory, setSendCategory] = useState('Shopping');
  const [sendLoading, setSendLoading] = useState(false);
  const [concurrencyLogs, setConcurrencyLogs] = useState([]);
  const [concurrencyLoading, setConcurrencyLoading] = useState(false);

  // Set Budget view states
  const [budgetValues, setBudgetValues] = useState({
    Groceries: 30,
    Transport: 20,
    Entertainment: 10,
    Shopping: 0
  });

  // Create User state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserBalance, setNewUserBalance] = useState('1250');

  // Synchronize Dark Mode CSS Class
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('darkMode', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('darkMode', 'false');
    }
  }, [darkMode]);

  useEffect(() => {
    fetchUsers();
  }, []);

  useEffect(() => {
    if (currentUser) {
      fetchDashboard(currentUser.id);
    }
  }, [currentUser]);

  const fetchUsers = async () => {
    try {
      const res = await axios.get(`${API_BASE}/users`);
      setUsers(res.data);
      if (res.data.length > 0 && !currentUser) {
        const lars = res.data.find(u => u.name.includes('Lars'));
        setCurrentUser(lars || res.data[0]);
      }
    } catch (err) {
      console.error('Failed to fetch users:', err);
    }
  };

  const fetchDashboard = async (userId) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/dashboard/${userId}`);
      const { wallet, transactions, budgets, databaseMode } = res.data;
      setBalance(wallet ? parseFloat(wallet.balance) : 0);
      setTransactions(transactions || []);
      setBudgets(budgets || []);
      setDbMode(databaseMode || 'in-memory-simulation');
    } catch (err) {
      console.error('Failed to fetch dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  // Perform transfer handler
  const handleTransfer = async (e, demoLock = false) => {
    if (e) e.preventDefault();
    if (!currentUser || !recipient || !sendAmount) return;
    
    setSendLoading(true);
    try {
      await axios.post(`${API_BASE}/transactions?demoLock=${demoLock ? 'true' : 'false'}`, {
        userId: currentUser.id,
        type: 'DEBIT',
        amount: parseFloat(sendAmount),
        rawMerchant: `Transfer to ${users.find(u => u.id === recipient)?.name || 'Recipient'}`,
        category: sendCategory,
        recipientId: recipient
      });
      
      setSendAmount('120');
      await fetchDashboard(currentUser.id);
      await fetchUsers();
      alert('Transfer completed successfully!');
    } catch (err) {
      console.warn('Transfer error:', err);
      await fetchDashboard(currentUser.id);
      alert(err.response?.data?.error || 'Transfer failed');
    } finally {
      setSendLoading(false);
    }
  };

  // Concurrent Double-Spend Simulator for Transfers
  const triggerTransferConcurrency = async () => {
    if (!currentUser || !recipient) {
      alert('Please select a recipient first.');
      return;
    }
    setConcurrencyLoading(true);
    setConcurrencyLogs([]);

    const payload = {
      userId: currentUser.id,
      type: 'DEBIT',
      amount: 150.00,
      rawMerchant: `Transfer to ${users.find(u => u.id === recipient)?.name || 'Recipient'}`,
      category: 'Shopping',
      recipientId: recipient
    };

    addLog('🚀 Triggering concurrent transfers of $150.00 to demonstrate double-spend lock...');
    addLog('👉 Transfer A: With demoLock=true (will acquire Valkey lock and delay for 1.5s)');
    addLog('👉 Transfer B: With demoLock=false (will fire 50ms later, attempting to bypass lock)');

    const requestA = axios.post(`${API_BASE}/transactions?demoLock=true`, payload);
    
    // Stagger Request B slightly to guarantee Request A arrives first
    await new Promise(resolve => setTimeout(resolve, 50));
    const requestB = axios.post(`${API_BASE}/transactions`, payload);

    try {
      const [resA, resB] = await Promise.allSettled([requestA, requestB]);

      if (resA.status === 'fulfilled') {
        addLog(`✅ Transfer A SUCCESS: Transferred $150.00. ID: ${resA.value.data.id.slice(0, 8)}...`);
      } else {
        addLog(`❌ Transfer A FAILED: ${resA.reason?.response?.data?.error || resA.reason?.message}`);
      }

      if (resB.status === 'fulfilled') {
        addLog(`✅ Transfer B SUCCESS: Transferred $150.00 (Double-Spend Protection FAILED!).`);
      } else {
        const errorData = resB.reason?.response?.data;
        const statusCode = resB.reason?.response?.status;
        if (statusCode === 409) {
          addLog(`🛡️ Transfer B BLOCKED (Status ${statusCode}): Valkey lock rejected: "${errorData?.error}"`);
          addLog(`🔐 Double-Spend prevented successfully!`);
        } else {
          addLog(`❌ Transfer B FAILED: ${errorData?.error || resB.reason?.message}`);
        }
      }
    } catch (err) {
      addLog(`❌ Concurrency execution error: ${err.message}`);
    } finally {
      setConcurrencyLoading(false);
      await fetchDashboard(currentUser.id);
      await fetchUsers();
    }
  };

  const addLog = (msg) => {
    setConcurrencyLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  // Change Budget Value handler
  const handleBudgetSliderChange = (categoryName, value) => {
    setBudgetValues(prev => ({
      ...prev,
      [categoryName]: value
    }));
  };

  // Settings: Add User
  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!newUserName || !newUserEmail) return;
    try {
      const res = await axios.post(`${API_BASE}/users`, {
        name: newUserName,
        email: newUserEmail,
        balance: newUserBalance
      });
      await fetchUsers();
      setCurrentUser(res.data);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserBalance('1000');
      alert('User created successfully!');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to create user');
    }
  };

  // Helper mappers
  const getIconComponent = (merchantName) => {
    const name = merchantName.toLowerCase();
    if (name.includes('uber') || name.includes('ride') || name.includes('taxi')) {
      return <Car className="w-4 h-4 text-scandi-500 dark:text-slate-400" />;
    }
    if (name.includes('coffee') || name.includes('starbucks')) {
      return <Coffee className="w-4 h-4 text-scandi-500" />;
    }
    return <ShoppingBag className="w-4 h-4 text-scandi-500 dark:text-slate-400" />;
  };

  // Budget progress helper
  const getBudgetForCategory = (catName) => {
    return budgets.find(b => b.category.toLowerCase() === catName.toLowerCase());
  };

  return (
    <div className="min-h-screen bg-white dark:bg-black text-neutral-900 dark:text-white flex font-sans antialiased selection:bg-violet-100 dark:selection:bg-brand-purple/20 transition-colors duration-200">
      
      <aside className="w-72 bg-[#fafafa] dark:bg-[#060606] border-r border-slate-200 dark:border-neutral-900 flex flex-col justify-between shrink-0 transition-colors duration-200">
        <div>
          {/* Logo Header */}
          <div className="px-7 py-9 flex items-center space-x-4">
            <div className="shrink-0 bg-gradient-to-tr from-brand-purple to-brand-pink p-3 rounded-2xl text-white shadow-lg shadow-brand-purple/20">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <span className="font-black text-lg tracking-tight text-neutral-900 dark:text-white leading-tight">Digital Wallet</span>
              <span className="text-[11px] font-black tracking-widest text-neutral-400 dark:text-neutral-500 uppercase mt-1">AI Ledger Hub</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="mt-2 space-y-7">
            {/* Category: HUB */}
            <div className="px-4.5">
              <span className="px-4 text-sm font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest block mb-3.5">GENERAL</span>
              <div className="space-y-2">
                {[
                  { id: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard },
                ].map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center space-x-4 px-5 py-4 text-base font-black tracking-wide rounded-2xl transition-all border cursor-pointer ${
                        isActive 
                          ? 'bg-violet-50 dark:bg-brand-purple/10 text-violet-700 dark:text-white border-violet-100 dark:border-brand-purple/20 shadow-md' 
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-white/[0.02] border-transparent'
                      }`}
                    >
                      <Icon className={`w-5 h-5 transition-colors ${isActive ? 'text-brand-purple' : 'text-neutral-400 dark:text-neutral-500'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category: TRANSACTIONS */}
            <div className="px-4.5">
              <span className="px-4 text-sm font-black text-neutral-400 dark:text-neutral-550 uppercase tracking-widest block mb-3.5">PAYMENTS</span>
              <div className="space-y-2">
                {[
                  { id: 'Send', label: 'Send Money', icon: SendIcon },
                  { id: 'Receive', label: 'Set Budget', icon: Download },
                ].map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center space-x-4 px-5 py-4 text-base font-black tracking-wide rounded-2xl transition-all border cursor-pointer ${
                        isActive 
                          ? 'bg-violet-50 dark:bg-brand-purple/10 text-violet-700 dark:text-white border-violet-100 dark:border-brand-purple/20 shadow-md' 
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-white/[0.02] border-transparent'
                      }`}
                    >
                      <Icon className={`w-5 h-5 transition-colors ${isActive ? 'text-brand-purple' : 'text-neutral-400 dark:text-neutral-500'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category: CONFIG & AUDIT */}
            <div className="px-4.5">
              <span className="px-4 text-sm font-black text-neutral-400 dark:text-neutral-550 uppercase tracking-widest block mb-3.5">MANAGEMENT</span>
              <div className="space-y-2">
                {[
                  { id: 'History', label: 'Ledger History', icon: History },
                  { id: 'Settings', label: 'Settings', icon: Settings }
                ].map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center space-x-4 px-5 py-4 text-base font-black tracking-wide rounded-2xl transition-all border cursor-pointer ${
                        isActive 
                          ? 'bg-violet-50 dark:bg-brand-purple/10 text-violet-700 dark:text-white border-violet-100 dark:border-brand-purple/20 shadow-md' 
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-100/50 dark:hover:bg-white/[0.02] border-transparent'
                      }`}
                    >
                      <Icon className={`w-5 h-5 transition-colors ${isActive ? 'text-brand-purple' : 'text-neutral-450 dark:text-neutral-500'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        </div>

        {/* Footer info in sidebar */}
        <div className="p-5 border-t border-slate-200 dark:border-neutral-900 bg-transparent">
          <div className="bg-neutral-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-900 rounded-2xl p-5 transition-all hover:bg-neutral-100/50 dark:hover:bg-white/[0.02] shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-black tracking-widest text-neutral-400 dark:text-neutral-500">
              <span>LEDGER CORE</span>
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
            </div>
            <div className="text-neutral-900 dark:text-white font-black uppercase mt-2.5 text-sm tracking-wide">
              {dbMode === 'postgres-live' ? 'PostgreSQL Live' : 'Emulator Mode'}
            </div>
            <div className="text-[10px] text-neutral-450 dark:text-neutral-500 font-mono font-bold mt-1.5 tracking-tight">
              Active Port: 6379 (Valkey)
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTAINER */}
      <div className="flex-1 flex flex-col min-w-0">
        
        {/* TOP HEADER */}
        <header className="bg-transparent px-9 py-7 flex items-center justify-between shrink-0 transition-all">
          <h2 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white uppercase">
            {activeTab === 'Receive' ? 'SET MONTHLY BUDGET' : activeTab === 'Send' ? 'SEND MONEY' : activeTab}
          </h2>

          <div className="flex items-center space-x-5">
            {/* Dark Mode Toggle Button */}
            <button 
              onClick={() => setDarkMode(!darkMode)}
              className="bg-neutral-50 dark:bg-brand-card border-2 border-slate-200 dark:border-neutral-900 p-3 rounded-2xl text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-950 shadow-md transition-all cursor-pointer"
              title="Toggle Dark Mode"
            >
              {darkMode ? <Sun className="w-5 h-5 text-amber-500" /> : <Moon className="w-5 h-5 text-slate-700" />}
            </button>

            {/* Active profile switch */}
            <div className="flex items-center space-x-3 bg-neutral-50 dark:bg-brand-card px-5 py-3 rounded-2xl border-2 border-slate-200 dark:border-neutral-900 shadow-md transition-all">
              <span className="text-xs text-neutral-400 dark:text-neutral-500 uppercase font-black tracking-widest">PROFILE:</span>
              <select 
                value={currentUser?.id || ''} 
                onChange={(e) => {
                  const user = users.find(u => u.id === e.target.value);
                  if (user) setCurrentUser(user);
                }}
                className="bg-transparent border-0 text-neutral-900 dark:text-white text-sm font-black focus:outline-none cursor-pointer"
              >
                {users.map(u => (
                  <option key={u.id} value={u.id} className="bg-white dark:bg-brand-card text-neutral-900 dark:text-white font-black">{u.name}</option>
                ))}
              </select>
            </div>

            <button className="bg-neutral-50 dark:bg-brand-card border-2 border-slate-200 dark:border-neutral-900 p-3 rounded-2xl text-neutral-400 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-white shadow-md transition-all cursor-pointer">
              <Bell className="w-5 h-5" />
            </button>

            <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-900 border-2 border-slate-200 dark:border-neutral-900 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
              <User className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
            </div>
          </div>
        </header>

        {/* CONTENT AREA */}
        <main className="flex-1 px-8 pb-8 overflow-y-auto min-h-0">
          
          {/* TAB 1: DASHBOARD */}
          {activeTab === 'Dashboard' && (
            <div className="space-y-9">
              
              {/* Asymmetrical upper grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-9 items-stretch">
                
                {/* Left Side: Balance and Expense Donut */}
                <div className="lg:col-span-5 flex flex-col space-y-9">
                  {/* BALANCE CARD */}
                  <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md flex-1 flex flex-col justify-center transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                    <span className="text-sm text-neutral-400 dark:text-neutral-500 uppercase tracking-widest font-black block">BALANCE</span>
                    <span className="text-6xl font-black text-neutral-900 dark:text-white mt-3 block tracking-tight">
                      ${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>

                  {/* AI EXPENSE SUMMARY */}
                  <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                    <h3 className="text-sm font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest mb-5">AI EXPENSE SUMMARY</h3>
                    
                    {/* SVG/Conic Donut Chart */}
                    <div className="flex justify-center items-center my-6">
                      <div className="relative w-44 h-44 rounded-full flex items-center justify-center border border-slate-100 dark:border-neutral-900 shadow-sm"
                           style={{
                             background: 'conic-gradient(#8b5cf6 0% 35%, #ec4899 35% 42%, #3b82f6 42% 77%, #64748b 77% 100%)'
                           }}>
                        {/* Cutout */}
                        <div className="w-28 h-28 rounded-full bg-white dark:bg-brand-card flex flex-col items-center justify-center">
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 uppercase tracking-widest font-black">Total Spent</span>
                          <span className="text-2xl font-black text-neutral-900 dark:text-white mt-1">$380.00</span>
                        </div>
                      </div>
                    </div>

                    {/* Donut Legend */}
                    <div className="grid grid-cols-2 gap-3 text-sm font-extrabold text-neutral-600 dark:text-neutral-400 mt-5 border-t border-slate-200 dark:border-neutral-900 pt-5">
                      <div className="flex items-center space-x-2">
                        <span className="w-3.5 h-3.5 rounded-lg bg-[#8b5cf6] shrink-0"></span>
                        <span>Dining (35%)</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="w-3.5 h-3.5 rounded-lg bg-[#ec4899] shrink-0"></span>
                        <span>Transport (7%)</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="w-3.5 h-3.5 rounded-lg bg-[#3b82f6] shrink-0"></span>
                        <span>Shopping (35%)</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="w-3.5 h-3.5 rounded-lg bg-[#64748b] shrink-0"></span>
                        <span>Other (23%)</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Side: Smart Category Tagging */}
                <div className="lg:col-span-7 bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md flex flex-col transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                  <h3 className="text-base font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest mb-7">SMART CATEGORY TAGGING</h3>
                  
                  <div className="space-y-8 flex-1 overflow-y-auto pr-1">
                    <div className="flex items-start space-x-5 pb-7 border-b border-slate-200 dark:border-neutral-900">
                      <div className="shrink-0 bg-brand-purple/10 text-brand-purple p-4 rounded-2xl border border-brand-purple/20 shadow-[0_0_15px_rgba(139,92,246,0.04)]">
                        <Car className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-4">
                          <span className="text-lg font-black text-neutral-900 dark:text-white tracking-tight uppercase">UBER RIDE</span>
                          <span className="text-xs bg-brand-purple/15 text-brand-purple px-3.5 py-1.5 rounded-xl font-black border border-brand-purple/20">
                            Transport / Essential
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 dark:text-neutral-450 mt-2 font-extrabold leading-relaxed">
                          Uber Ride to downtown office branch.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start space-x-5 pb-7 border-b border-slate-200 dark:border-neutral-900">
                      <div className="shrink-0 bg-brand-pink/10 text-brand-pink p-4 rounded-2xl border border-brand-pink/20 shadow-[0_0_15px_rgba(236,72,153,0.04)]">
                        <Coffee className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-4">
                          <span className="text-lg font-black text-neutral-900 dark:text-white tracking-tight uppercase">COFFEE</span>
                          <span className="text-xs bg-brand-pink/15 text-brand-pink px-3.5 py-1.5 rounded-xl font-black border border-brand-pink/20">
                            Dining / Discretionary
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 dark:text-neutral-450 mt-2 font-extrabold leading-relaxed">
                          Espresso at local coffee shop.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start space-x-5 pb-7 border-b border-slate-200 dark:border-neutral-900">
                      <div className="shrink-0 bg-brand-purple/10 text-brand-purple p-4 rounded-2xl border border-brand-purple/20 shadow-[0_0_15px_rgba(139,92,246,0.04)]">
                        <Car className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-4">
                          <span className="text-lg font-black text-neutral-900 dark:text-white tracking-tight uppercase">UBER RIDE</span>
                          <span className="text-xs bg-brand-purple/15 text-brand-purple px-3.5 py-1.5 rounded-xl font-black border border-brand-purple/20">
                            Transport / Essential
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 dark:text-neutral-455 mt-2 font-extrabold leading-relaxed">
                          Late night taxi transfer back home.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start space-x-5 pb-7 border-b border-slate-200 dark:border-neutral-900">
                      <div className="shrink-0 bg-brand-purple/10 text-brand-purple p-4 rounded-2xl border border-brand-purple/20 shadow-[0_0_15px_rgba(139,92,246,0.04)]">
                        <Car className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-4">
                          <span className="text-lg font-black text-neutral-900 dark:text-white tracking-tight uppercase">UBER RIDE</span>
                          <span className="text-xs bg-brand-purple/15 text-brand-purple px-3.5 py-1.5 rounded-xl font-black border border-brand-purple/20">
                            Transport / Essential
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 dark:text-neutral-455 mt-2 font-extrabold leading-relaxed">
                          Uber Ride to airport terminal.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start space-x-5 pb-7 border-b border-slate-200 dark:border-neutral-900">
                      <div className="shrink-0 bg-brand-pink/10 text-brand-pink p-4 rounded-2xl border border-brand-pink/20 shadow-[0_0_15px_rgba(236,72,153,0.04)]">
                        <Coffee className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-4">
                          <span className="text-lg font-black text-neutral-900 dark:text-white tracking-tight uppercase">COFFEE</span>
                          <span className="text-xs bg-brand-pink/15 text-brand-pink px-3.5 py-1.5 rounded-xl font-black border border-brand-pink/20">
                            Dining / Discretionary
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 dark:text-neutral-455 mt-2 font-extrabold leading-relaxed">
                          Latte and pastry at bakery.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start space-x-5">
                      <div className="shrink-0 bg-brand-pink/10 text-brand-pink p-4 rounded-2xl border border-brand-pink/20 shadow-[0_0_15px_rgba(236,72,153,0.04)]">
                        <Coffee className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-4">
                          <span className="text-lg font-black text-neutral-900 dark:text-white tracking-tight uppercase">COFFEE</span>
                          <span className="text-xs bg-brand-pink/15 text-brand-pink px-3.5 py-1.5 rounded-xl font-black border border-brand-pink/20">
                            Dining / Discretionary
                          </span>
                        </div>
                        <p className="text-sm text-neutral-600 dark:text-neutral-455 mt-2 font-extrabold leading-relaxed">
                          Quick coffee run before team meeting.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Lower Section */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-9 items-stretch">
                
                {/* Left Card: Active Budget Progress */}
                <div className="lg:col-span-5 bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md flex flex-col justify-between transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                  <h3 className="text-sm font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest mb-5">ACTIVE BUDGET PROGRESS</h3>
                  
                  <div className="space-y-6 py-3">
                    {[
                      { name: 'Groceries', limit: 400, defaultSpent: 260, colorClass: 'from-violet-500 to-indigo-500' },
                      { name: 'Transport', limit: 150, defaultSpent: 30, colorClass: 'from-blue-500 to-cyan-500' },
                      { name: 'Entertainment', limit: 200, defaultSpent: 30, colorClass: 'from-pink-500 to-rose-500' },
                      { name: 'Shopping', limit: 300, defaultSpent: 60, colorClass: 'from-amber-500 to-orange-500' }
                    ].map(cat => {
                      const budget = getBudgetForCategory(cat.name);
                      const spent = budget ? parseFloat(budget.spent) : cat.defaultSpent;
                      const limit = budget ? parseFloat(budget.limit) : cat.limit;
                      const percent = Math.min(100, Math.round((spent / limit) * 100));
                      return (
                        <div key={cat.name} className="space-y-2">
                          <div className="flex justify-between text-base font-black">
                            <span className="text-neutral-900 dark:text-white">{cat.name}</span>
                            <span className="text-neutral-500 dark:text-neutral-400">{percent}% Used</span>
                          </div>
                          <div className="w-full bg-slate-200 dark:bg-white/[0.04] h-4 rounded-full overflow-hidden border border-slate-350 dark:border-neutral-905">
                            <div 
                              style={{ width: `${percent}%` }} 
                              className={`bg-gradient-to-r ${cat.colorClass} h-full transition-all`}
                            ></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Card: AI Budget Coach Advice */}
                <div className="lg:col-span-7 bg-violet-50/50 dark:bg-brand-purple/[0.02] border border-violet-200 dark:border-brand-purple/20 rounded-3xl p-8 shadow-md flex flex-col justify-between">
                  <h3 className="text-sm font-black text-violet-750 dark:text-brand-purple uppercase tracking-widest mb-5 flex items-center space-x-2.5">
                    <Lightbulb className="w-5 h-5 text-brand-purple" />
                    <span>AI BUDGET COACH ADVICE</span>
                  </h3>
                  
                  <div className="space-y-6 text-sm font-extrabold text-neutral-600 dark:text-neutral-350">
                    <div className="pb-5 border-b border-violet-100/50 dark:border-neutral-900">
                      <strong className="text-neutral-900 dark:text-white block font-black text-base uppercase">Groceries $350</strong>
                      <span className="block mt-2 text-neutral-500 dark:text-neutral-400">Try to limit restaurant spend for more grocery funds. Keep grocery spending centered around home cooking.</span>
                    </div>
                    <div className="pb-5 border-b border-violet-100/50 dark:border-neutral-900">
                      <strong className="text-neutral-900 dark:text-white block font-black text-base uppercase">Entertainment $150</strong>
                      <span className="block mt-2 text-neutral-500 dark:text-neutral-400">Last month's spending was high; review subscription plans and active memberships.</span>
                    </div>
                    <div>
                      <strong className="text-neutral-900 dark:text-white block font-black text-base uppercase">Shopping $150</strong>
                      <span className="block mt-2 text-neutral-500 dark:text-neutral-400">Try to limit impulse purchases. Consider delaying large discretionary buys by a week.</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom attribution */}
              <div className="text-center text-xs text-neutral-400 dark:text-neutral-550 font-bold py-6 border-t border-slate-200 dark:border-neutral-900">
                Powered by Valkey & Breeth AI
              </div>
            </div>
          )}

                {/* TAB 2: SEND (SEND MONEY VIEW) */}
          {activeTab === 'Send' && (
            <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:space-x-9 space-y-9 md:space-y-0 items-start justify-center">
              
              {/* Phone Mockup simulator */}
              <div className="w-80 border-[10px] border-slate-300 dark:border-neutral-800 rounded-[44px] bg-neutral-100 dark:bg-neutral-950 p-3.5 shadow-2xl relative shrink-0 transition-colors duration-200">
                {/* Screen Notch */}
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-36 h-5.5 bg-slate-300 dark:bg-neutral-800 rounded-b-2xl z-20"></div>
                
                {/* Phone screen container */}
                <div className="bg-white dark:bg-black rounded-[30px] p-5 pt-9 text-neutral-900 dark:text-white min-h-[480px] overflow-hidden flex flex-col justify-between transition-colors duration-200 border border-slate-200 dark:border-neutral-900">
                  <div>
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-slate-200 dark:border-neutral-900 pb-2.5 mb-5">
                      <span className="text-[11px] font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest">Mobile View</span>
                      <Smartphone className="w-4 h-4 text-neutral-400 dark:text-neutral-500" />
                    </div>

                    <h4 className="text-[11px] font-black text-neutral-450 dark:text-neutral-500 tracking-widest uppercase mb-4">Active Budget Progress</h4>
                    
                    <div className="space-y-4">
                      {[
                        { name: 'Groceries', value: '65% Used', progress: 65, colorClass: 'bg-violet-500' },
                        { name: 'Entertainment', value: '30% Used', progress: 30, colorClass: 'bg-pink-500' },
                        { name: 'Shopping', value: '20% Used', progress: 20, colorClass: 'bg-blue-500' }
                      ].map(bar => (
                        <div key={bar.name} className="space-y-1.5">
                          <div className="flex justify-between text-xs font-extrabold">
                            <span className="text-neutral-800 dark:text-neutral-200">{bar.name}</span>
                            <span className="text-neutral-500 dark:text-neutral-400">{bar.value}</span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-neutral-900 h-2 rounded-full overflow-hidden border border-slate-200 dark:border-neutral-950">
                            <div 
                              style={{ width: `${bar.progress}%` }} 
                              className={`${bar.colorClass} h-full`}
                            ></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Weekend strategy coach panel */}
                  <div className="bg-violet-50/50 dark:bg-neutral-955 border border-violet-100 dark:border-neutral-900 rounded-2xl p-4.5 shadow-sm mt-5">
                    <h5 className="text-[10px] font-black text-violet-750 dark:text-brand-purple uppercase tracking-wider mb-1">WEEKEND STRATEGY COACH</h5>
                    <p className="text-xs text-neutral-600 dark:text-neutral-350 leading-relaxed mt-1.5 font-bold">
                      You have $50 left in Entertainment. Instead of ordering dinner tonight, try cooking a meal at home to save $35 for Sunday.
                    </p>
                  </div>
                </div>
              </div>

              {/* Send Money Form Panel */}
              <div className="flex-1 max-w-lg space-y-8">
                
                {/* Send Money Form Card */}
                <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md space-y-7 transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                  <h3 className="text-sm font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest">SEND MONEY</h3>
                  
                  <form onSubmit={(e) => handleTransfer(e, false)} className="space-y-5">
                    <div className="flex flex-col">
                      <label className="text-xs text-neutral-400 dark:text-neutral-500 font-black uppercase mb-2 tracking-wider">Recipient's Wallet ID</label>
                      <select
                        value={recipient}
                        onChange={e => setRecipient(e.target.value)}
                        className="bg-white dark:bg-black border border-slate-205 dark:border-neutral-850 text-neutral-900 dark:text-white text-sm font-black rounded-2xl p-4 focus:border-brand-purple/40 focus:outline-none cursor-pointer"
                        required
                      >
                        <option value="" className="bg-white dark:bg-black font-black">Select Recipient</option>
                        {users.filter(u => u.id !== currentUser?.id).map(u => (
                          <option key={u.id} value={u.id} className="bg-white dark:bg-black font-black">{u.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col">
                      <label className="text-xs text-neutral-400 dark:text-neutral-500 font-black uppercase mb-2 tracking-wider">Amount ($)</label>
                      <input 
                        type="number" 
                        value={sendAmount}
                        onChange={e => setSendAmount(e.target.value)}
                        className="bg-white dark:bg-black border border-slate-205 dark:border-neutral-850 text-neutral-900 dark:text-white text-sm font-black rounded-2xl p-4 focus:border-brand-purple/40 focus:outline-none"
                        required
                      />
                    </div>

                    {recipient && (
                      <div className="bg-white dark:bg-black border border-slate-200 dark:border-neutral-900 rounded-2xl p-4.5 flex items-center justify-between">
                        <div className="flex items-center space-x-3.5">
                          <div className="w-9 h-9 rounded-full bg-violet-50 dark:bg-brand-purple/10 text-brand-purple dark:text-brand-purple-light flex items-center justify-center font-black text-xs">
                            {users.find(u => u.id === recipient)?.name.charAt(0)}
                          </div>
                          <span className="text-sm font-extrabold text-neutral-850 dark:text-neutral-200">
                            {users.find(u => u.id === recipient)?.name}
                          </span>
                        </div>
                        <span className="text-base font-black text-neutral-900 dark:text-white">${sendAmount}</span>
                      </div>
                    )}

                    {/* Proactive spending insight banner */}
                    {recipient && sendAmount && (
                      <div className="bg-violet-50/50 dark:bg-brand-purple/[0.02] border border-violet-200 dark:border-brand-purple/20 rounded-2xl p-5 text-xs text-neutral-700 dark:text-neutral-350 space-y-1.5">
                        <strong className="text-brand-purple dark:text-brand-purple-light block uppercase tracking-widest font-black text-[10px]">PROACTIVE SPENDING INSIGHT</strong>
                        <p className="leading-relaxed text-xs font-extrabold">
                          This transfer of ${sendAmount} to {users.find(u => u.id === recipient)?.name} uses {((parseFloat(sendAmount) / 300) * 100).toFixed(0)}% of your remaining 'Shopping' budget. Consider delaying other purchases this week.
                        </p>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={sendLoading || !recipient}
                      className="w-full bg-gradient-to-r from-brand-purple to-brand-pink hover:from-brand-purpleDark hover:to-brand-pinkDark text-white font-black text-sm py-4 rounded-2xl flex items-center justify-center space-x-2 transition-all shadow-lg shadow-brand-purple/15 hover:shadow-brand-purple/25 cursor-pointer disabled:opacity-50 tracking-widest uppercase"
                    >
                      {sendLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                      <span>CONFIRM</span>
                    </button>
                  </form>

                  <div className="text-center text-xs text-neutral-450 dark:text-neutral-500 font-bold pt-2">
                    Powered by Valkey & Breeth AI
                  </div>
                </div>

                {/* Double-spend simulator */}
                <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md space-y-5 transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                  <h4 className="text-xs font-black text-neutral-400 dark:text-neutral-500 uppercase tracking-widest">VALKEY DOUBLE-SPEND BENCH</h4>
                  <button 
                    onClick={triggerTransferConcurrency}
                    disabled={concurrencyLoading || !recipient}
                    className="w-full border-2 border-brand-purple/20 text-brand-purple hover:bg-brand-purple/5 dark:border-brand-purple/30 dark:text-brand-purple-light dark:hover:bg-brand-purple/10 font-black text-sm py-3.5 rounded-2xl flex items-center justify-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Test Double-Spend Concurrency</span>
                  </button>

                  <div className="bg-white dark:bg-black rounded-2xl p-4.5 h-[140px] overflow-y-auto font-mono text-[11px] font-bold text-[#475569] dark:text-neutral-450 border border-slate-205 dark:border-neutral-900">
                    {concurrencyLogs.length === 0 ? (
                      <span className="italic text-neutral-400 dark:text-neutral-500 font-extrabold">Log console output. Select recipient and trigger.</span>
                    ) : (
                      concurrencyLogs.map((log, idx) => (
                        <div key={idx} className={log.includes('SUCCESS') ? 'text-emerald-600 dark:text-emerald-400' : log.includes('BLOCKED') ? 'text-brand-pink dark:text-brand-pink font-extrabold' : 'text-neutral-500 dark:text-neutral-450'}>
                          {log}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

                   {/* TAB 3: RECEIVE (SET MONTHLY BUDGET VIEW) */}
          {activeTab === 'Receive' && (
            <div className="max-w-5xl mx-auto space-y-8">
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-9 items-start">
                
                {/* Sliders Card */}
                <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md space-y-7 transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                  <div className="space-y-7">
                    {[
                      { name: 'Groceries', value: budgetValues.Groceries },
                      { name: 'Transport', value: budgetValues.Transport },
                      { name: 'Entertainment', value: budgetValues.Entertainment },
                      { name: 'Shopping', value: budgetValues.Shopping }
                    ].map(cat => (
                      <div key={cat.name} className="space-y-3">
                        <div className="flex justify-between items-center text-sm font-black">
                          <span className="text-neutral-900 dark:text-white">{cat.name}</span>
                          <span className="text-brand-purple dark:text-brand-purple-light font-black">{cat.value}%</span>
                        </div>
                        <div className="relative flex items-center">
                          <input 
                            type="range" 
                            min="0" 
                            max="100" 
                            value={cat.value}
                            onChange={(e) => handleBudgetSliderChange(cat.name, parseInt(e.target.value))}
                            className="w-full h-2.5 bg-slate-200 dark:bg-neutral-900 rounded-lg appearance-none cursor-pointer accent-[#8b5cf6] border border-slate-300 dark:border-neutral-950"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* AI Budget coach advice card */}
                <div className="bg-violet-50/50 dark:bg-brand-purple/[0.02] border border-violet-200 dark:border-brand-purple/20 rounded-3xl p-8 shadow-md flex flex-col justify-between">
                  <h3 className="text-sm font-black text-violet-750 dark:text-brand-purple uppercase tracking-widest mb-5 flex items-center space-x-2.5">
                    <Lightbulb className="w-5 h-5 text-brand-purple" />
                    <span>AI BUDGET COACH ADVICE</span>
                  </h3>
                  
                  <div className="space-y-6 text-sm font-extrabold text-neutral-600 dark:text-neutral-350">
                    <div className="pb-5 border-b border-violet-100/50 dark:border-neutral-900">
                      <strong className="text-neutral-900 dark:text-white block font-black text-base uppercase">Groceries $350</strong>
                      <span className="block mt-2 text-neutral-550 dark:text-neutral-400">Try to limit restaurant spend for more grocery funds. Keep grocery spending centered around home cooking.</span>
                    </div>
                    <div className="pb-5 border-b border-violet-100/50 dark:border-slate-800/60">
                      <strong className="text-neutral-900 dark:text-white block font-black text-base uppercase">Entertainment $150</strong>
                      <span className="block mt-2 text-neutral-550 dark:text-neutral-400">Last month's spending was high; review subscription plans and active memberships.</span>
                    </div>
                    <div>
                      <strong className="text-neutral-900 dark:text-white block font-black text-base uppercase">Shopping $150</strong>
                      <span className="block mt-2 text-neutral-550 dark:text-neutral-400">Try to limit impulse purchases. Consider delaying large discretionary buys by a week.</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom attribution */}
              <div className="text-center text-xs text-neutral-400 dark:text-neutral-550 font-bold py-6 border-t border-slate-200 dark:border-neutral-900">
                Powered by Valkey & Breeth AI
              </div>

            </div>
          )}

                {/* TAB 4: HISTORY */}
          {activeTab === 'History' && (
            <div className="max-w-5xl mx-auto bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
              <div className="flex items-center justify-between mb-5 border-b border-slate-200 dark:border-neutral-900 pb-4">
                <h3 className="text-sm font-black text-neutral-450 dark:text-neutral-500 uppercase tracking-widest">Transaction Ledger</h3>
                <span className="text-sm font-black text-neutral-450 dark:text-neutral-400">{transactions.length} records</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-neutral-600 dark:text-neutral-350">
                  <thead className="text-xs font-black text-neutral-400 dark:text-neutral-550 uppercase border-b border-slate-200 dark:border-neutral-900 tracking-widest">
                    <tr>
                      <th className="py-4">Date</th>
                      <th>Raw Merchant</th>
                      <th>Clean Merchant</th>
                      <th>Category</th>
                      <th>Intent</th>
                      <th>Risk</th>
                      <th>Status</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-neutral-900">
                    {transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-100/50 dark:hover:bg-white/[0.01] transition-colors">
                        <td className="py-4 text-xs font-extrabold text-neutral-400 dark:text-neutral-500">
                          {new Date(tx.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="font-mono text-xs font-bold max-w-[150px] truncate text-neutral-450 dark:text-neutral-400" title={tx.rawMerchant}>
                          {tx.rawMerchant}
                        </td>
                        <td className="font-black text-neutral-900 dark:text-white text-sm">{tx.cleanMerchant}</td>
                        <td className="font-extrabold text-neutral-800 dark:text-neutral-250">{tx.category}</td>
                        <td>
                          <span className={`px-3 py-1 rounded-lg text-xs font-black border ${tx.intent === 'Essential' ? 'bg-violet-50 text-violet-750 border-violet-200/50 dark:bg-brand-purple/10 dark:text-brand-purple-light dark:border-brand-purple/20' : 'bg-pink-50 text-pink-750 border-pink-200/50 dark:bg-brand-pink/10 dark:text-brand-pink-light dark:border-brand-pink/20'}`}>
                            {tx.intent}
                          </span>
                        </td>
                        <td>
                          <span className="font-mono font-black text-sm text-neutral-850 dark:text-neutral-200">{tx.breethRiskScore.toFixed(2)}</span>
                        </td>
                        <td>
                          <span className={`px-3 py-1 rounded-lg text-xs font-black border ${tx.status === 'SETTLED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200/50 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20' : 'bg-red-50 text-red-650 border-red-200/50 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20'}`}>
                            {tx.status}
                          </span>
                        </td>
                        <td className={`text-right font-black font-mono text-sm ${tx.type === 'DEBIT' ? 'text-neutral-900 dark:text-white' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {tx.type === 'DEBIT' ? '-' : '+'}${parseFloat(tx.amount).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: SETTINGS */}
          {activeTab === 'Settings' && (
            <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-9">
              
              {/* Account Creator */}
              <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md space-y-7 transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                <div>
                  <h3 className="text-sm font-black text-neutral-450 dark:text-neutral-550 uppercase tracking-widest mb-1.5">Create User Profile</h3>
                  <p className="text-sm font-extrabold text-neutral-500">Add user profiles to toggle and test transfers.</p>
                </div>

                <form onSubmit={handleCreateUser} className="space-y-5">
                  <div className="flex flex-col">
                    <label className="text-xs text-neutral-400 dark:text-neutral-500 font-black uppercase mb-2 tracking-wider">Full Name</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Lars Thorne" 
                      value={newUserName}
                      onChange={e => setNewUserName(e.target.value)}
                      className="bg-white dark:bg-black border border-slate-205 dark:border-neutral-850 rounded-2xl p-4 text-sm font-extrabold text-neutral-900 dark:text-white focus:border-brand-purple/40 focus:outline-none transition-all"
                      required
                    />
                  </div>
                  <div className="flex flex-col">
                    <label className="text-xs text-neutral-400 dark:text-neutral-500 font-black uppercase mb-2 tracking-wider">Email</label>
                    <input 
                      type="email" 
                      placeholder="e.g. lars@bank.com" 
                      value={newUserEmail}
                      onChange={e => setNewUserEmail(e.target.value)}
                      className="bg-white dark:bg-black border border-slate-205 dark:border-neutral-850 rounded-2xl p-4 text-sm font-extrabold text-neutral-900 dark:text-white focus:border-brand-purple/40 focus:outline-none transition-all"
                      required
                    />
                  </div>
                  <div className="flex flex-col">
                    <label className="text-xs text-neutral-400 dark:text-neutral-500 font-black uppercase mb-2 tracking-wider">Starting Balance ($)</label>
                    <input 
                      type="number" 
                      placeholder="1250" 
                      value={newUserBalance}
                      onChange={e => setNewUserBalance(e.target.value)}
                      className="bg-white dark:bg-black border border-slate-205 dark:border-neutral-850 rounded-2xl p-4 text-sm font-extrabold text-neutral-900 dark:text-white focus:border-brand-purple/40 focus:outline-none transition-all"
                      required
                    />
                  </div>
                  <button 
                    type="submit" 
                    className="w-full bg-gradient-to-r from-brand-purple to-brand-pink hover:from-brand-purpleDark hover:to-brand-pinkDark text-white font-black text-sm py-4 rounded-2xl transition-all shadow-lg shadow-brand-purple/15 hover:shadow-brand-purple/25 cursor-pointer uppercase tracking-widest"
                  >
                    Create Profile
                  </button>
                </form>
              </div>

              {/* Diagnostic metadata details */}
              <div className="bg-neutral-50 dark:bg-brand-card border border-slate-200 dark:border-neutral-900 rounded-3xl p-8 shadow-md space-y-7 transition-all hover:border-brand-purple/20 dark:hover:border-brand-purple/30 hover:shadow-[0_0_25px_rgba(139,92,246,0.05)] duration-300">
                <div>
                  <h3 className="text-sm font-black text-neutral-450 dark:text-neutral-550 uppercase tracking-widest mb-1.5">System Diagnostics</h3>
                  <p className="text-sm font-extrabold text-neutral-500">System diagnostic states and configuration scopes.</p>
                </div>

                <div className="space-y-5 text-sm">
                  <div className="flex justify-between border-b border-slate-100 dark:border-neutral-900 pb-3">
                    <span className="text-neutral-500 font-extrabold">Valkey Cache Port:</span>
                    <span className="font-mono font-black text-neutral-900 dark:text-white">6379</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 dark:border-neutral-900 pb-3">
                    <span className="text-neutral-500 font-extrabold">Breeth AI Engine:</span>
                    <span className="font-mono font-black text-neutral-900 dark:text-white">v1 (api.thebreeth.com)</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 dark:border-neutral-900 pb-3">
                    <span className="text-neutral-500 font-extrabold">Prisma Client Driver:</span>
                    <span className="font-mono font-black text-neutral-900 dark:text-white">@prisma/client</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-extrabold">Database Engine:</span>
                    <span className="font-mono font-black text-neutral-900 dark:text-white">{dbMode === 'postgres-live' ? 'PostgreSQL' : 'Local Emulator'}</span>
                  </div>
                </div>
              </div>

            </div>
          )}

        </main>

      </div>

    </div>
  );
}

export default App;
