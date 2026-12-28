import React, { useState, useEffect, useMemo } from 'react';
import { Person, Expense, Stats } from './types';
import { StatsBoard } from './components/StatsBoard';
import { PersonList } from './components/PersonList';
import { ExpenseList } from './components/ExpenseList';
import { QuoteDisplay } from './components/QuoteDisplay';
import { generateMotivationMessage } from './services/geminiService';
import { subscribeToData, saveData } from './services/storageService';
import {
  getMaxEffectiveContribution,
  getPersonDebt,
  isPersonMikrop,
  isSameMonthYear
} from './utils/coffeeMath';
import { Plus, Download, Settings, Loader2, Coffee, Sparkles, Wifi, Lock, Unlock, LogOut, X, Coins, Edit3, Check } from 'lucide-react';

const SETTINGS_KEY = 'office-coffee-settings';

// Simple ID generator fallback
const generateId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).substring(2);
};

const App: React.FC = () => {
  // Data State
  const [people, setPeople] = useState<Person[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  
  // UI State
  const [activeTab, setActiveTab] = useState<'income' | 'expense'>('income');
  const [isLoadingData, setIsLoadingData] = useState(true);
  
  // Auth State
  const [isAdmin, setIsAdmin] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState(false);

  // Input State
  const [newName, setNewName] = useState('');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState<string>('');
  
  // Settings State
  const [coffeePrice, setCoffeePrice] = useState<number>(300); // Default monthly contribution (Aidat)
  const [isEditingAidat, setIsEditingAidat] = useState(false);
  const [aidatInput, setAidatInput] = useState<string>("300");
  const [coffeeConsumption, setCoffeeConsumption] = useState<number>(0);
  const [fundStartDate, setFundStartDate] = useState<string>(new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [showSettings, setShowSettings] = useState(false);
  const [generatedMessage, setGeneratedMessage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [mikropFilter, setMikropFilter] = useState(false);

  // Load data
  useEffect(() => {
    // Load Settings
    const savedSettings = localStorage.getItem(SETTINGS_KEY);
    if (savedSettings) {
      try {
        const settings = JSON.parse(savedSettings);
        if (settings.price) {
          setCoffeePrice(settings.price);
          setAidatInput(settings.price.toString());
        }
        setCoffeeConsumption(settings.consumption || 0);
        setFundStartDate(settings.startDate || new Date().toISOString().slice(0, 7));
      } catch (e) {
        console.error("Failed to load settings", e);
      }
    }

    // Subscribe to Cloud Data
    setIsLoadingData(true);
    const unsubscribe = subscribeToData((dataPeople, dataExpenses, cloudSettings) => {
      const migratedPeople = dataPeople.map(p => {
        const normalizedTotal = p.totalPaid === undefined
          ? (p.hasPaid ? 300 : 0)
          : (Number(p.totalPaid) || 0);
        const normalizedOffset = p.startingOffset !== undefined
          ? (Number(p.startingOffset) || 0)
          : undefined;
        return {
          ...p,
          totalPaid: normalizedTotal,
          ...(normalizedOffset !== undefined ? { startingOffset: normalizedOffset } : {}),
          ...(p.totalPaid === undefined && p.datePaid ? { lastPaymentDate: p.datePaid } : {})
        };
      });

      setPeople(migratedPeople);
      setExpenses(dataExpenses);
      if (cloudSettings?.monthlyDue) {
        setCoffeePrice(cloudSettings.monthlyDue);
        setAidatInput(cloudSettings.monthlyDue.toString());
      }
      setIsLoadingData(false);
    });

    return () => unsubscribe();
  }, []);

  // Save Settings
  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ 
      price: coffeePrice, 
      consumption: coffeeConsumption,
      startDate: fundStartDate 
    }));
  }, [coffeePrice, coffeeConsumption, fundStartDate]);

  // Calculated Fund Months
  const totalFundMonths = useMemo(() => {
    const start = new Date(fundStartDate + "-01");
    const now = new Date();
    return (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) + 1;
  }, [fundStartDate]);

  // Active max effective contribution (real payments + join-time exemption offset)
  const maxEffectiveContribution = useMemo(() => {
    return getMaxEffectiveContribution(people);
  }, [people]);

  // Derived Stats
  const stats: Stats = useMemo(() => {
    const now = new Date();

    // Total collected is sum of all totalPaid (real money only, including those who left!)
    const totalCollected = people.reduce((sum, p) => sum + (Number(p.totalPaid) || 0), 0);
    const totalSpent = expenses.reduce((sum, exp) => sum + exp.amount, 0);
    
    // Support active members calculations
    const activePeople = people.filter(p => !p.hasLeft);

    // Contributors for the CURRENT month among active people
    const monthlyContributors = activePeople.filter(p => isSameMonthYear(p.lastPaymentDate, now)).length;

    // Mikrop count matches the exact filter shown when clicking the Mikrop card
    const mikropCount = activePeople.filter(p => isPersonMikrop(p, maxEffectiveContribution, now)).length;

    // Overall Debt relative to the top effective contributor among active people
    const totalDebt = activePeople.reduce((sum, p) => {
        return sum + getPersonDebt(p, maxEffectiveContribution);
    }, 0);

    return {
      totalPeople: activePeople.length,
      contributorsCount: monthlyContributors,
      zeroContributionCount: mikropCount,
      totalCollected: totalCollected,
      totalSpent: totalSpent,
      totalDebt: totalDebt,
      remainingBalance: totalCollected - totalSpent,
      monthlyDue: coffeePrice
    };
  }, [people, expenses, coffeePrice, maxEffectiveContribution]);

  // Handlers
  const handleLogin = (e: React.FormEvent) => {
      e.preventDefault();
      const correctPassword = process.env.VITE_ADMIN_PASSWORD || "2012";
      if (passwordInput === correctPassword) {
          setIsAdmin(true);
          setShowLoginModal(false);
          setPasswordInput("");
          setLoginError(false);
      } else {
          setLoginError(true);
      }
  };

  const handleLogout = () => {
      setIsAdmin(false);
      setShowSettings(false);
      setIsEditingAidat(false);
  };

  const handleUpdateAidat = (newPrice: number) => {
    if (!isAdmin) return;
    if (isNaN(newPrice) || newPrice <= 0) return;
    setCoffeePrice(newPrice);
    setAidatInput(newPrice.toString());
    setIsEditingAidat(false);
    saveData(people, expenses, {
      monthlyDue: newPrice,
      consumption: coffeeConsumption,
      startDate: fundStartDate
    });
  };

  const handleSaveAidatInline = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(aidatInput);
    if (!isNaN(val) && val > 0) {
      handleUpdateAidat(val);
    }
  };

  const handleAddData = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    if (activeTab === 'income') {
        if (!newName.trim()) return;
        const currentMaxEffective = getMaxEffectiveContribution(people);
        const newPerson: Person = {
            id: generateId(),
            name: newName.trim(),
            totalPaid: 0, // New person starts with 0 real cash paid
            joinedAt: new Date().toISOString(),
            startingOffset: currentMaxEffective // Exempt from past contributions before joining
        };
        const updatedPeople = [...people, newPerson];
        setPeople(updatedPeople);
        saveData(updatedPeople, expenses, {
          monthlyDue: coffeePrice,
          consumption: coffeeConsumption,
          startDate: fundStartDate
        });
        setNewName('');
    } else {
        if (!expenseDesc.trim() || !expenseAmount) return;
        const newExpense: Expense = {
            id: generateId(),
            description: expenseDesc.trim(),
            amount: Number(expenseAmount),
            date: new Date().toISOString()
        };
        const updatedExpenses = [...expenses, newExpense];
        setExpenses(updatedExpenses);
        saveData(people, updatedExpenses, {
          monthlyDue: coffeePrice,
          consumption: coffeeConsumption,
          startDate: fundStartDate
        });
        setExpenseDesc('');
        setExpenseAmount('');
    }
  };

  const handleAddPayment = (id: string, amount: number) => {
      if (!isAdmin) return;
      const updatedPeople = people.map(p => {
          if (p.id === id) {
              return {
                  ...p,
                  totalPaid: (Number(p.totalPaid) || 0) + Number(amount),
                  lastPaymentDate: new Date().toISOString()
              };
          }
          return p;
      });
      setPeople(updatedPeople);
      saveData(updatedPeople, expenses, {
        monthlyDue: coffeePrice,
        consumption: coffeeConsumption,
        startDate: fundStartDate
      });
  };

  const handleDeletePerson = (id: string) => {
    if (!isAdmin) return;
    if (window.confirm('Kişi silinecek. Onaylıyor musunuz?')) {
      const updatedPeople = people.filter(p => p.id !== id);
      setPeople(updatedPeople);
      saveData(updatedPeople, expenses, {
        monthlyDue: coffeePrice,
        consumption: coffeeConsumption,
        startDate: fundStartDate
      });
    }
  };

  const handleDeleteExpense = (id: string) => {
     if (!isAdmin) return;
     if (window.confirm('Harcama kaydı silinecek. Onaylıyor musunuz?')) {
        const updatedExpenses = expenses.filter(e => e.id !== id);
        setExpenses(updatedExpenses);
        saveData(people, updatedExpenses, {
          monthlyDue: coffeePrice,
          consumption: coffeeConsumption,
          startDate: fundStartDate
        });
     }
  }

  const handleRate = (id: string, feedback: string) => {
    // Anyone can edit notes/feedback, no isAdmin check.
    const updatedPeople = people.map(p => {
      if (p.id === id) return { ...p, satisfaction: feedback };
      return p;
    });
    setPeople(updatedPeople);
    saveData(updatedPeople, expenses, {
      monthlyDue: coffeePrice,
      consumption: coffeeConsumption,
      startDate: fundStartDate
    });
  }

  const handleLeaveFund = (id: string) => {
    if (!isAdmin) return;
    if (window.confirm('Bu kişi fondan ayrılacak olarak işaretlenecek. Ödediği eski paralar kasada kalacak ancak kendisi listeden gizlenecektir. Onaylıyor musunuz?')) {
      const updatedPeople = people.map(p => {
        if (p.id === id) return { ...p, hasLeft: true };
        return p;
      });
      setPeople(updatedPeople);
      saveData(updatedPeople, expenses, {
        monthlyDue: coffeePrice,
        consumption: coffeeConsumption,
        startDate: fundStartDate
      });
    }
  };

  const handleResetMemberDebt = (id: string) => {
    if (!isAdmin) return;
    if (window.confirm('Bu kişinin geçmiş borcu sıfırlanacak ve borç bugünden itibaren saymaya başlayacaktır. Ödediği mevcut tutar kasada korunur. Onaylıyor musunuz?')) {
      const currentMaxEffective = getMaxEffectiveContribution(people);
      const updatedPeople = people.map(p => {
        if (p.id === id) {
          const paid = Number(p.totalPaid) || 0;
          return {
            ...p,
            joinedAt: new Date().toISOString(),
            startingOffset: Math.max(0, currentMaxEffective - paid)
          };
        }
        return p;
      });
      setPeople(updatedPeople);
      saveData(updatedPeople, expenses, {
        monthlyDue: coffeePrice,
        consumption: coffeeConsumption,
        startDate: fundStartDate
      });
    }
  };


  const handleExportExcel = () => {
    const BOM = "\uFEFF";
    let csvContent = BOM;

    if (activeTab === 'income') {
        const headers = "İsim,Toplam Ödenen,Son Ödeme Tarihi,Not\n";
        const rows = people.map(p => {
            const date = p.lastPaymentDate ? new Date(p.lastPaymentDate).toLocaleDateString('tr-TR') : "-";
            const feedback = p.satisfaction ? p.satisfaction.replace(/"/g, '""') : "-";
            return `"${p.name}","${p.totalPaid}","${date}","${feedback}"`;
        }).join("\n");
        csvContent += headers + rows;
    } else {
        const headers = "Açıklama,Tarih,Tutar\n";
        const rows = expenses.map(e => {
            const date = new Date(e.date).toLocaleDateString('tr-TR');
            return `"${e.description}","${date}","${e.amount}"`;
        }).join("\n");
        csvContent += headers + rows;
    }

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `KAHVE_${activeTab === 'income' ? 'GELIR' : 'GIDER'}_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleGenerateMessage = async () => {
    setIsGenerating(true);
    setGeneratedMessage(null);
    
    const now = new Date();

    const activePeople = people.filter(p => !p.hasLeft);
    const maxActiveEffective = getMaxEffectiveContribution(activePeople);
    const mikroplar = activePeople.filter(p => isPersonMikrop(p, maxActiveEffective, now));
    const monthlyPayers = activePeople
      .filter(p => isSameMonthYear(p.lastPaymentDate, now))
      .sort((a,b) => (b.totalPaid || 0) - (a.totalPaid || 0));
    
    const msg = await generateMotivationMessage(mikroplar, monthlyPayers);
    setGeneratedMessage(msg);
    setIsGenerating(false);
  };

  return (
    <div className="min-h-screen bg-[#F9F7F5] text-[#332B26] font-sans selection:bg-[#FAEDCD] selection:text-[#7F5539]">
      
      {/* Top Bar */}
      <div className="w-full bg-white/80 backdrop-blur-sm border-b border-theme-100 py-2 px-4 flex justify-between items-center text-[10px] uppercase tracking-widest shadow-sm sticky top-0 z-50">
         <span className="text-theme-400 font-bold">İzmir B.B. • Oda 2012</span>
         <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
                {isLoadingData ? (
                <><Loader2 size={12} className="animate-spin text-accent-DEFAULT" /> Yükleniyor</>
                ) : (
                <><Wifi size={12} className="text-[#A5A58D]" /> Sistem Aktif</>
                )}
            </div>
            
            {/* Login/Logout Button */}
            {isAdmin ? (
                 <button onClick={handleLogout} className="flex items-center gap-1 text-[#E5989B] hover:text-[#D4A373] transition-colors font-bold">
                     <LogOut size={12} /> ÇIKIŞ
                 </button>
            ) : (
                 <button onClick={() => setShowLoginModal(true)} className="flex items-center gap-1 text-theme-400 hover:text-accent-DEFAULT transition-colors font-bold">
                     <Lock size={12} /> GİRİŞ
                 </button>
            )}
         </div>
      </div>

      {/* Login Modal */}
      {showLoginModal && (
          <div className="fixed inset-0 z-[60] bg-black/20 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm border border-theme-100 animate-in zoom-in-95">
                  <div className="flex justify-between items-center mb-4">
                      <h3 className="font-bold text-theme-800 flex items-center gap-2">
                          <Lock size={18} className="text-accent-DEFAULT" /> Yönetici Girişi
                      </h3>
                      <button onClick={() => setShowLoginModal(false)} className="text-theme-400 hover:text-theme-600">
                          <X size={20} />
                      </button>
                  </div>
                  <form onSubmit={handleLogin}>
                      <input 
                        type="password" 
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="Şifre"
                        className={`w-full bg-[#F9F7F5] border ${loginError ? 'border-red-300' : 'border-theme-200'} rounded-xl p-3 mb-4 focus:outline-none focus:border-accent-DEFAULT text-center tracking-widest font-mono text-lg`}
                        autoFocus
                      />
                      <button type="submit" className="w-full bg-theme-800 text-white py-3 rounded-xl font-bold hover:bg-accent-DEFAULT transition-colors">
                          Giriş Yap
                      </button>
                  </form>
              </div>
          </div>
      )}

      <div className="max-w-5xl mx-auto px-4 md:px-6 py-10">
        
        {/* Header */}
        <header className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="flex items-center gap-4">
             <div className="bg-gradient-to-br from-[#D4A373] to-[#B08968] p-4 rounded-3xl text-white shadow-lg shadow-[#D4A373]/30">
                <Coffee size={40} strokeWidth={1.5} />
             </div>
             <div>
                <h2 className="text-xs font-bold text-accent-DEFAULT uppercase tracking-[0.2em] mb-1">
                  Ofis İçi Dayanışma
                </h2>
                <h1 className="text-4xl md:text-5xl font-black text-theme-800 tracking-tight leading-none">
                  Filtre Kahve<br/><span className="text-[#B0A090]">Fonu.</span>
                </h1>
             </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
             {/* Aidat Display & Inline Editor */}
             <div className="flex items-center gap-3 bg-white border border-theme-200/90 shadow-sm rounded-2xl px-4 py-2.5 transition-all">
                <div className="p-2.5 bg-[#FAEDCD] text-[#7F5539] rounded-xl flex items-center justify-center shadow-xs">
                   <Coins size={20} />
                </div>
                <div>
                   <span className="block text-[10px] font-black uppercase tracking-wider text-theme-400">
                      Aylık Aidat
                   </span>
                   {isEditingAidat && isAdmin ? (
                      <form onSubmit={handleSaveAidatInline} className="flex items-center gap-1.5 mt-0.5">
                         <span className="font-bold text-theme-600 text-sm">₺</span>
                         <input 
                            type="number"
                            value={aidatInput}
                            onChange={(e) => setAidatInput(e.target.value)}
                            className="w-20 px-2 py-0.5 text-sm font-bold font-mono border border-accent-DEFAULT rounded-lg outline-none bg-[#F9F7F5] text-theme-800"
                            autoFocus
                            min="1"
                         />
                         <button
                            type="submit"
                            className="p-1 bg-theme-800 text-white hover:bg-accent-DEFAULT rounded-lg transition-colors"
                            title="Kaydet"
                         >
                            <Check size={14} />
                         </button>
                         <button
                            type="button"
                            onClick={() => {
                               setIsEditingAidat(false);
                               setAidatInput(coffeePrice.toString());
                            }}
                            className="p-1 text-theme-400 hover:text-red-500 rounded-lg transition-colors"
                            title="İptal"
                         >
                            <X size={14} />
                         </button>
                      </form>
                   ) : (
                      <div className="flex items-center gap-2 mt-0.5">
                         <span className="text-xl font-black text-theme-800 font-mono leading-none">
                            ₺{coffeePrice}
                         </span>
                         {isAdmin ? (
                            <button
                               onClick={() => {
                                  setAidatInput(coffeePrice.toString());
                                  setIsEditingAidat(true);
                               }}
                               className="flex items-center gap-1 text-[11px] font-bold text-accent-DEFAULT hover:text-theme-800 px-2 py-0.5 rounded-md hover:bg-theme-50 transition-colors border border-transparent hover:border-theme-200"
                               title="Aidat Tutarını Değiştir"
                            >
                               <Edit3 size={12} />
                               <span>Değiştir</span>
                            </button>
                         ) : (
                            <span className="text-[10px] font-bold text-theme-400 bg-theme-50 px-1.5 py-0.5 rounded">
                               / ay
                            </span>
                         )}
                      </div>
                   )}
                </div>
             </div>

             {isAdmin && (
                <button onClick={() => setShowSettings(!showSettings)} className="px-4 py-3 rounded-2xl text-sm font-bold uppercase tracking-wider bg-white text-theme-500 border border-theme-100 hover:border-accent-DEFAULT hover:text-accent-DEFAULT transition-all flex items-center gap-2 shadow-xs" title="Parametreler">
                    <Settings size={18} />
                </button>
             )}
             <button onClick={handleExportExcel} className="px-4 py-3 rounded-2xl text-sm font-bold uppercase tracking-wider bg-white text-theme-500 border border-theme-100 hover:border-accent-DEFAULT hover:text-accent-DEFAULT transition-all flex items-center gap-2 shadow-xs">
                <Download size={18} /> Excel
             </button>
          </div>
        </header>

        {/* Quote */}
        <QuoteDisplay />

        {/* Settings */}
        {showSettings && isAdmin && (
          <div className="mb-8 bg-white p-6 border border-theme-100 shadow-xl rounded-2xl animate-in fade-in slide-in-from-top-2">
             <div className="flex items-center gap-2 mb-4 pb-2 border-b border-theme-50">
               <Settings size={18} className="text-accent-DEFAULT" />
               <span className="font-bold uppercase tracking-widest text-theme-500 text-sm">Parametreler</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
               <div className="group">
                  <label className="block text-xs font-bold text-theme-400 uppercase tracking-wider mb-2">Aylık Aidat Tutarı (TL)</label>
                  <input 
                    type="number" 
                    value={coffeePrice} 
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCoffeePrice(val);
                      setAidatInput(val.toString());
                    }} 
                    className="w-full bg-[#F9F7F5] border border-theme-200 rounded-xl outline-none py-3 px-4 text-lg font-mono text-theme-800" 
                  />
                  <p className="text-[10px] text-theme-300 mt-1">Aylık toplanacak aidat ve kişi başı borç ayı hesaplama tutarı.</p>
               </div>
               <div className="group">
                  <label className="block text-xs font-bold text-theme-400 uppercase tracking-wider mb-2">Aylık Hedef (Gr)</label>
                  <input type="number" value={coffeeConsumption} onChange={(e) => setCoffeeConsumption(Number(e.target.value))} className="w-full bg-[#F9F7F5] border border-theme-200 rounded-xl outline-none py-3 px-4 text-lg font-mono text-theme-800" />
               </div>
               <div className="group">
                  <label className="block text-xs font-bold text-theme-400 uppercase tracking-wider mb-2">Fon Başlangıç Ayı</label>
                  <input type="month" value={fundStartDate} onChange={(e) => setFundStartDate(e.target.value)} className="w-full bg-[#F9F7F5] border border-theme-200 rounded-xl outline-none py-3 px-4 text-lg font-mono text-theme-800" />
                  <p className="text-[10px] text-theme-300 mt-1">Borç hesaplaması için başlangıç tarihi.</p>
               </div>
            </div>
            <div className="mt-6 flex justify-end">
               <button 
                onClick={() => {
                  setShowSettings(false);
                  saveData(people, expenses, {
                    monthlyDue: coffeePrice,
                    consumption: coffeeConsumption,
                    startDate: fundStartDate
                  });
                }} 
                className="bg-theme-800 text-white hover:bg-accent-DEFAULT px-8 py-3 rounded-xl font-bold uppercase tracking-wider transition-colors text-xs shadow-lg shadow-theme-200"
               >
                 Kaydet & Kapat
               </button>
            </div>
          </div>
        )}

        <StatsBoard 
            stats={stats} 
            mikropActive={mikropFilter}
            onMikropToggle={() => setMikropFilter(!mikropFilter)}
        />

        {/* TABS */}
        <div className="flex gap-4 mb-4 border-b border-theme-200">
            <button 
                onClick={() => setActiveTab('income')}
                className={`pb-2 px-4 text-sm font-bold uppercase tracking-wider transition-all border-b-2 ${activeTab === 'income' ? 'border-accent-DEFAULT text-accent-DEFAULT' : 'border-transparent text-theme-400 hover:text-theme-600'}`}
            >
                Ödeme Listesi
            </button>
            <button 
                onClick={() => setActiveTab('expense')}
                className={`pb-2 px-4 text-sm font-bold uppercase tracking-wider transition-all border-b-2 ${activeTab === 'expense' ? 'border-[#E5989B] text-[#E5989B]' : 'border-transparent text-theme-400 hover:text-theme-600'}`}
            >
                Harcamalar
            </button>
        </div>

        {/* Dynamic Form & Action Bar (Only visible to Admin) */}
        {isAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
            <div className="lg:col-span-2">
                <form onSubmit={handleAddData} className="flex gap-2">
                    {activeTab === 'income' ? (
                        <input
                            type="text"
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="Yeni Kişi Ekle..."
                            className="flex-1 bg-white border border-theme-200 rounded-2xl p-5 text-theme-800 placeholder:text-theme-300 focus:outline-none focus:border-accent-DEFAULT focus:ring-2 focus:ring-accent-light transition-all font-bold text-sm tracking-wide shadow-sm"
                        />
                    ) : (
                        <div className="flex-1 flex gap-2">
                            <input
                                type="text"
                                value={expenseDesc}
                                onChange={(e) => setExpenseDesc(e.target.value)}
                                placeholder="Ne alındı? (Örn: Filtre kağıdı)"
                                className="flex-[2] bg-white border border-theme-200 rounded-2xl p-5 text-theme-800 placeholder:text-theme-300 focus:outline-none focus:border-[#E5989B] focus:ring-2 focus:ring-[#FFE5E5] transition-all font-bold text-sm tracking-wide shadow-sm"
                            />
                            <input
                                type="number"
                                value={expenseAmount}
                                onChange={(e) => setExpenseAmount(e.target.value)}
                                placeholder="Tutar"
                                className="flex-1 bg-white border border-theme-200 rounded-2xl p-5 text-theme-800 placeholder:text-theme-300 focus:outline-none focus:border-[#E5989B] focus:ring-2 focus:ring-[#FFE5E5] transition-all font-bold text-sm tracking-wide shadow-sm"
                            />
                        </div>
                    )}
                    
                    <button 
                        type="submit"
                        className={`text-white px-8 rounded-2xl transition-colors shadow-md shadow-theme-200 ${activeTab === 'income' ? 'bg-theme-800 hover:bg-accent-DEFAULT' : 'bg-[#E5989B] hover:bg-[#D4A373]'}`}
                    >
                        <Plus size={24} />
                    </button>
                </form>
            </div>

            {/* AI Button (Only visible on Income tab or generally available) */}
            <div className="lg:col-span-1">
                <button 
                    onClick={handleGenerateMessage}
                    disabled={isGenerating || people.length === 0}
                    className="w-full h-full flex items-center justify-between px-6 py-4 bg-white border border-theme-200 rounded-2xl hover:border-accent-DEFAULT hover:shadow-md transition-all group disabled:opacity-50"
                >
                    <div className="text-left">
                        <span className="block text-[10px] font-bold uppercase text-theme-400 tracking-widest group-hover:text-accent-DEFAULT transition-colors">
                        Yapay Zeka
                        </span>
                        <span className="font-bold text-theme-600 text-sm">Mesaj Oluştur</span>
                    </div>
                    {isGenerating ? <Loader2 className="animate-spin text-accent-DEFAULT" /> : <Sparkles size={20} className="text-[#E5989B] group-hover:text-[#D4A373]" />}
                </button>
            </div>
            </div>
        )}

        {/* Non-Admin AI output view or just spacing if Admin */}
        {!isAdmin && (
             <div className="mb-6 flex justify-end">
                <button 
                    onClick={handleGenerateMessage}
                    disabled={isGenerating || people.length === 0}
                    className="flex items-center gap-2 px-4 py-2 bg-white border border-theme-200 rounded-xl hover:border-accent-DEFAULT transition-all group disabled:opacity-50 text-xs font-bold text-theme-500 uppercase tracking-wider"
                >
                    {isGenerating ? <Loader2 size={16} className="animate-spin text-accent-DEFAULT" /> : <Sparkles size={16} className="text-[#E5989B]" />}
                    {isGenerating ? "Yazıyor..." : "Yapay Zeka Mesajı"}
                </button>
             </div>
        )}

        {/* AI Output */}
        {generatedMessage && (
           <div className="mb-8 bg-[#FFF0F3] text-[#6D3B3E] p-8 rounded-2xl border border-[#FFCCD5] relative overflow-hidden animate-in zoom-in-95">
              <div className="absolute top-0 right-0 p-4 opacity-20">
                 <Sparkles size={120} />
              </div>
              <p className="font-medium text-xl font-serif italic relative z-10 leading-relaxed">"{generatedMessage}"</p>
           </div>
        )}

        {/* Content List */}
        {activeTab === 'income' ? (
            <PersonList 
                people={people
                  .filter(p => !p.hasLeft)
                  .filter(p => !mikropFilter || isPersonMikrop(p, maxEffectiveContribution))} 
                onAddPayment={handleAddPayment} 
                onDelete={handleDeletePerson}
                onLeaveFund={handleLeaveFund}
                onResetDebt={handleResetMemberDebt}
                onRate={handleRate}
                defaultAmount={coffeePrice}
                isAdmin={isAdmin}
                totalFundMonths={totalFundMonths}
                maxContribution={maxEffectiveContribution}
            />
        ) : (
            <ExpenseList 
                expenses={expenses}
                onDelete={handleDeleteExpense}
                isAdmin={isAdmin}
            />
        )}

        <footer className="mt-16 border-t border-theme-200 pt-8 text-center">
           <div className="inline-flex items-center justify-center p-3 bg-white rounded-full mb-4 shadow-sm border border-theme-50">
              <Coffee size={20} className="text-accent-DEFAULT" />
           </div>
           <p className="text-xs font-bold text-theme-400 uppercase tracking-[0.2em]">
              İzmir Büyükşehir Belediyesi • Oda 2012
           </p>
           <p className="text-[10px] text-theme-300 mt-2">Afiyet Olsun.</p>
        </footer>

      </div>
    </div>
  );
};

export default App;