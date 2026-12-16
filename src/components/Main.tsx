import { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Users, ReceiptIndianRupee, Calculator, ListChecks, ReceiptText, Send, ExternalLink, BadgePercent, ScanText, Loader2, X, Edit2, Check, Hash, Minus, Clock, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';

// Color palette for friend avatars
const AVATAR_COLORS = [
  'bg-blue-500',
  'bg-green-500',
  'bg-purple-500',
  'bg-pink-500',
  'bg-yellow-500',
  'bg-red-500',
  'bg-indigo-500',
  'bg-teal-500',
  'bg-orange-500',
  'bg-cyan-500',
];

const FRIEND_GROUPS = {
  'ecityhp': ['Ananya S.', 'Madhurima G.', 'Shaun A.', 'Sai', 'Calvin', 'Gaman', 'Sanjana S.', 'Siddhant✨', 'Sharanya N.', 'Hardhik S.', 'Akshay k.'],
  'hsr': ['Calvin', 'Gaman', 'Hardhik S.', 'Jason'],
};

// Helper function to get friend color
const getFriendColor = (index) => {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
};

// Helper function to get initials
const getInitials = (name) => {
  return name
    .split(' ')
    .map(word => word[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
};
const generateShareMessage = (perPerson, billAmount, totalCalculated, difference) => {
  let message = `*ShareFare - Bill Split Summary*\n\n`;
  message += `Bill Amount: ₹${toNum(billAmount).toFixed(2)}\n\n`;
  message += `*Individual Breakdown:*\n`;

  Object.values(perPerson).forEach((person) => {
    message += `• ${person.name}: ₹${person.amount.toFixed(2)}\n`;
  });

  return encodeURIComponent(message);
};

// ---------------------------------------------------------------------------
// Persistence
// localStorage is used (not sessionStorage or cookies):
//  - sessionStorage is wiped when the tab closes, so history would be lost.
//  - cookies are capped at ~4KB and get sent with every request.
//  - localStorage survives tab/browser restarts and holds ~5MB.
// ---------------------------------------------------------------------------
const DRAFT_KEY = 'shareFare:draft:v1';     // the bill currently on screen (restored after reload/crash)
const HISTORY_KEY = 'shareFare:history:v1'; // every saved bill, newest first
const FRIENDS_KEY = 'shareFareFriends';
const MAX_HISTORY = 50;

const SCAN_ENDPOINT = 'https://enki-service.vercel.app/api/share-fare-service';
const SPLITWISE_ENDPOINT = 'https://enki-service.vercel.app/api/splitwise-add-expense';

const readStorage = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
};

const writeStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('Local storage not available or full');
  }
};

// Empty or invalid number inputs count as 0 (parseFloat('') is NaN)
const toNum = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

const formatBillDate = (timestamp) =>
  new Date(timestamp).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

// ---------------------------------------------------------------------------
// Network error handling
// ---------------------------------------------------------------------------

// fetch() rejects with a vague "Failed to fetch" when the network is down / blocked.
const safeFetch = async (url, options) => {
  try {
    return await fetch(url, options);
  } catch (e) {
    throw Object.assign(
      new Error('Could not reach the server. Check your internet connection and try again.'),
      { network: true, original: e?.message }
    );
  }
};

const throwIfNotOk = async (response, fallbackMessage) => {
  if (response.ok) return;
  const body = await response.text().catch(() => '');
  let message = '';
  try {
    const json = JSON.parse(body);
    message = typeof json.error === 'string' ? json.error : json.error?.message || json.message || '';
  } catch (e) {
    // body wasn't JSON (e.g. an HTML 500 page) - fall through to the fallback message
  }
  throw Object.assign(new Error(message || fallbackMessage), {
    status: response.status,
    statusText: response.statusText,
    body,
  });
};

const readJson = (response) =>
  response.json().catch(() => {
    throw new Error('The server sent a response that could not be read.');
  });

// Short message for the user + technical details shown behind "View more details".
const describeFetchError = (error, endpoint, fallbackMessage) => {
  const lines = [`Request: ${endpoint}`];
  if (error?.status) {
    lines.push(`HTTP status: ${error.status}${error.statusText ? ` ${error.statusText}` : ''}`);
  } else if (error?.network) {
    lines.push('HTTP status: no response received (offline, CORS block or server unreachable)');
  }
  lines.push(`Reason: ${error?.message || 'Unknown error'}`);
  if (error?.original) lines.push(`Browser error: ${error.original}`);
  if (error?.body) lines.push(`Server response: ${String(error.body).slice(0, 500)}`);
  lines.push(`Online: ${navigator.onLine ? 'yes' : 'no'}`);
  lines.push(`Time: ${new Date().toISOString()}`);

  return {
    id: Date.now(),
    message: error?.message || fallbackMessage,
    details: lines.join('\n'),
  };
};

// Error box shown under the action that failed. Details are hidden until "View more details" is clicked.
const ErrorNotice = ({ error, onDismiss }: { error: any; onDismiss?: () => void }) => {
  const [open, setOpen] = useState(false);
  if (!error) return null;

  return (
    <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
      <div className="flex items-start gap-2">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <p>{error.message}</p>
          {error.details && (
            <button
              type="button"
              onClick={() => setOpen(prev => !prev)}
              aria-expanded={open}
              className="mt-1 inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:text-red-900"
            >
              {open ? 'Hide details' : 'View more details'}
              {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
        </div>
        {onDismiss && (
          <button type="button" onClick={onDismiss} aria-label="Dismiss error" className="text-red-400 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {open && error.details && (
        <pre className="mt-2 p-2 bg-white border border-red-200 rounded text-xs text-red-800 whitespace-pre-wrap break-words">
          {error.details}
        </pre>
      )}
    </div>
  );
};

export default function Main() {
  // Restore whatever was on screen last time (reload, crash, closed tab...)
  const [draft] = useState(() => readStorage(DRAFT_KEY, null));
  const [history, setHistory] = useState(() => readStorage(HISTORY_KEY, []));

  const [billAmount, setBillAmount] = useState(draft?.billAmount ?? '');
  const [currentBillId, setCurrentBillId] = useState(draft?.currentBillId ?? null);
  const [friends, setFriends] = useState(draft?.friends ?? []);
  const [expenses, setExpenses] = useState(draft?.expenses ?? []);
  const [expenseShares, setExpenseShares] = useState(draft?.expenseShares ?? []);
  const [savedFriendNames, setSavedFriendNames] = useState([]);

  const [newFriendName, setNewFriendName] = useState(draft?.newFriendName ?? '');
  const [groupCode, setGroupCode] = useState('');
  const [groupCodeError, setGroupCodeError] = useState('');
  const [newExpense, setNewExpense] = useState(draft?.newExpense ?? { dish_name: '', cost: '' });
  const [selectedFriends, setSelectedFriends] = useState(draft?.selectedFriends ?? []);
  const [selectedQuantities, setSelectedQuantities] = useState(draft?.selectedQuantities ?? {});

  const [taxAmount, setTaxAmount] = useState(draft?.taxAmount ?? '0');
  const [serviceFee, setServiceFee] = useState(draft?.serviceFee ?? '0');
  const [tips, setTips] = useState(draft?.tips ?? '0');
  const [discountType, setDiscountType] = useState(draft?.discountType ?? 'flat');
  const [discountValue, setDiscountValue] = useState(draft?.discountValue ?? '0');

  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<any>(null);
  const fileInputRef = useRef(null);

  const [editingExpenseId, setEditingExpenseId] = useState(draft?.editingExpenseId ?? null);
  const [editingExpenseShares, setEditingExpenseShares] = useState(draft?.editingExpenseShares ?? []);
  const [editingQuantities, setEditingQuantities] = useState(draft?.editingQuantities ?? {});

  const [splitwiseLoading, setSplitWiseLoading] = useState(false);
  const [splitwiseError, setSplitwiseError] = useState<any>(null);

  const [isEditingBillAmount, setIsEditingBillAmount] = useState(false);
  const [editedBillAmount, setEditedBillAmount] = useState(draft?.billAmount ?? '');

  // Load quick-add friend names on mount
  useEffect(() => {
    const saved = readStorage(FRIENDS_KEY, []);
    if (Array.isArray(saved)) setSavedFriendNames(saved);
  }, []);

  // Update edited bill amount when billAmount changes
  useEffect(() => {
    setEditedBillAmount(billAmount);
  }, [billAmount]);

  // Save friends whenever they change
  useEffect(() => {
    if (friends.length > 0) {
      const names = friends.map(f => f.name);
      writeStorage(FRIENDS_KEY, names);
      setSavedFriendNames(names);
    }
  }, [friends]);

  // Autosave the full working state on every change, so a reload or interruption
  // (even mid-typing) brings back exactly what was on screen.
  useEffect(() => {
    writeStorage(DRAFT_KEY, {
      billAmount, currentBillId, friends, expenses, expenseShares,
      newFriendName, newExpense, selectedFriends, selectedQuantities,
      taxAmount, serviceFee, tips, discountType, discountValue,
      editingExpenseId, editingExpenseShares, editingQuantities,
    });
  }, [
    billAmount, currentBillId, friends, expenses, expenseShares,
    newFriendName, newExpense, selectedFriends, selectedQuantities,
    taxAmount, serviceFee, tips, discountType, discountValue,
    editingExpenseId, editingExpenseShares, editingQuantities,
  ]);

  // Keep the current bill up to date in the history list (ignores empty bills).
  useEffect(() => {
    if (!currentBillId) return;
    if (friends.length === 0 && expenses.length === 0) return;

    const data = { billAmount, friends, expenses, expenseShares, taxAmount, serviceFee, tips, discountType, discountValue };

    setHistory(prev => {
      const existing = prev.find(b => b.id === currentBillId);
      if (existing && JSON.stringify(existing.data) === JSON.stringify(data)) return prev;
      const now = Date.now();
      const entry = { id: currentBillId, createdAt: existing?.createdAt ?? now, updatedAt: now, data };
      return [entry, ...prev.filter(b => b.id !== currentBillId)].slice(0, MAX_HISTORY);
    });
  }, [currentBillId, billAmount, friends, expenses, expenseShares, taxAmount, serviceFee, tips, discountType, discountValue]);

  // Persist history whenever it changes
  useEffect(() => {
    writeStorage(HISTORY_KEY, history);
  }, [history]);

  const createBill = () => {
    if (!billAmount || parseFloat(billAmount) <= 0) return;
    setCurrentBillId(Date.now().toString());
  };

  const shareOnWhatsApp = () => {
    const message = generateShareMessage(perPerson, billAmount, totalCalculated, difference);
    const whatsappUrl = `https://wa.me/?text=${message}`;
    window.open(whatsappUrl, '_blank');
  };

  const processBillImage = async (file) => {
    setIsProcessing(true);
    setUploadError(null);
    let response;

    try {
      const formData = new FormData();
      formData.append("file", file);

      response = await safeFetch(SCAN_ENDPOINT, {
        method: "POST",
        body: formData,
      });

      await throwIfNotOk(response, 'Failed to process image');

      const data = await readJson(response);

      if (!data.success || !data.billData) {
        throw new Error('Invalid response format from server');
      }

      const billData = data.billData;

      // Set bill amount
      if (billData.total) {
        setBillAmount(billData.total.toString());
      }

      // Create bill and add expenses
      const newBillId = Date.now().toString();
      setCurrentBillId(newBillId);

      // Set common costs
      if (billData.tax) setTaxAmount(billData.tax.toString());
      if (billData.serviceFee) setServiceFee(billData.serviceFee.toString());
      if (billData.tips) setTips(billData.tips.toString());
      if (billData.discount) {
        setDiscountValue(billData.discount.toString());
        setDiscountType('flat');
      }

      // Add items as expenses (without any friend assignments initially)
      if (billData.items && billData.items.length > 0) {
        const newExpenses = billData.items.map((item, index) => ({
          id: `${newBillId}-${index}`,
          dish_name: item.name,
          cost: toNum(item.price)
        }));
        setExpenses(newExpenses);
      }

      setUploadError(null);
    } catch (error) {
      console.error('Error processing bill:', error);
      setUploadError(describeFetchError(error, SCAN_ENDPOINT, 'Failed to process bill image. Please try again.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setUploadError({ id: Date.now(), message: 'Please upload an image file' });
        return;
      }
      processBillImage(file);
    }
  };

  const addFriend = () => {
    if (!newFriendName.trim() || !currentBillId) return;

    const newFriend = {
      id: Date.now().toString(),
      name: newFriendName.trim()
    };

    setFriends([...friends, newFriend]);
    setNewFriendName('');
  };

  const applyGroupCode = () => {
    if (!groupCode.trim() || !currentBillId) return;

    const friendNames = FRIEND_GROUPS[groupCode.toLowerCase()];

    if (!friendNames) {
      setGroupCodeError('Invalid group code');
      return;
    }

    // Add all friends from the group
    const newFriends = friendNames.map((name, index) => ({
      id: `${Date.now()}-${index}`,
      name: name
    }));

    setFriends([...friends, ...newFriends]);
    setGroupCode('');
    setGroupCodeError('');
  };

  const removeFriend = (friendId) => {
    setFriends(friends.filter(f => f.id !== friendId));
    setExpenseShares(expenseShares.filter(es => es.friend_id !== friendId));
  };

  // Toggle a friend's inclusion in the "who ordered this" selection for a new expense.
  // Selecting a friend starts them at quantity 1; deselecting clears their quantity.
  const toggleFriendSelection = (friendId) => {
    setSelectedFriends(prev => {
      if (prev.includes(friendId)) {
        setSelectedQuantities(q => {
          const next = { ...q };
          delete next[friendId];
          return next;
        });
        return prev.filter(id => id !== friendId);
      }
      setSelectedQuantities(q => ({ ...q, [friendId]: 1 }));
      return [...prev, friendId];
    });
  };

  const updateSelectedQuantity = (friendId, delta) => {
    setSelectedQuantities(prev => {
      const current = prev[friendId] || 1;
      const next = Math.max(1, current + delta);
      return { ...prev, [friendId]: next };
    });
  };

  const addExpense = () => {
    if (!newExpense.dish_name.trim() || !newExpense.cost || parseFloat(newExpense.cost) <= 0 || !currentBillId || selectedFriends.length === 0) return;

    const expense = {
      id: Date.now().toString(),
      dish_name: newExpense.dish_name.trim(),
      cost: parseFloat(newExpense.cost)
    };

    setExpenses([...expenses, expense]);

    const shares = selectedFriends.map(friendId => ({
      id: `${expense.id}-${friendId}`,
      expense_id: expense.id,
      friend_id: friendId,
      quantity: selectedQuantities[friendId] || 1
    }));

    setExpenseShares([...expenseShares, ...shares]);
    setNewExpense({ dish_name: '', cost: '' });
    setSelectedFriends([]);
    setSelectedQuantities({});
  };

  const removeExpense = (expenseId) => {
    setExpenses(expenses.filter(e => e.id !== expenseId));
    setExpenseShares(expenseShares.filter(es => es.expense_id !== expenseId));
    if (editingExpenseId === expenseId) {
      setEditingExpenseId(null);
      setEditingExpenseShares([]);
      setEditingQuantities({});
    }
  };

  const startEditingExpense = (expenseId) => {
    const currentShares = expenseShares.filter(es => es.expense_id === expenseId);
    setEditingExpenseId(expenseId);
    setEditingExpenseShares(currentShares.map(es => es.friend_id));
    const quantities = {};
    currentShares.forEach(es => {
      quantities[es.friend_id] = es.quantity || 1;
    });
    setEditingQuantities(quantities);
  };

  const toggleEditingFriend = (friendId) => {
    setEditingExpenseShares(prev => {
      if (prev.includes(friendId)) {
        setEditingQuantities(q => {
          const next = { ...q };
          delete next[friendId];
          return next;
        });
        return prev.filter(id => id !== friendId);
      }
      setEditingQuantities(q => ({ ...q, [friendId]: 1 }));
      return [...prev, friendId];
    });
  };

  const updateEditingQuantity = (friendId, delta) => {
    setEditingQuantities(prev => {
      const current = prev[friendId] || 1;
      const next = Math.max(1, current + delta);
      return { ...prev, [friendId]: next };
    });
  };

  const sendToSplitwise = async () => {
  setSplitWiseLoading(true);
  setSplitwiseError(null);

  try {
    const expenseData = Object.values(perPerson).map(person => ({
      name: person.name,
      amount: person.amount,
    }));

    const response = await safeFetch(SPLITWISE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        billAmount: toNum(billAmount),
        billDescription: `ShareFare Bill`,
        expenses: expenseData
      })
    });

    await throwIfNotOk(response, 'Failed to sync with Splitwise');

    const data = await readJson(response);

    if (data.notFound && data.notFound.length > 0) {
      alert(`${data.message}\n\nThese friends weren't found in your Splitwise account. Please add them first:\n${data.notFound.join(', ')}`);
    } else {
      const splitwiseUrl = 'https://secure.splitwise.com/applinks/open';
      const splitwiseWeb = 'https://secure.splitwise.com';
      
      // Try to open the app first, fallback to web
      window.location.href = splitwiseUrl;
      setTimeout(() => {
        window.open(splitwiseWeb, '_blank');
      }, 500);
    }
    
  } catch (error) {
    setSplitwiseError(describeFetchError(error, SPLITWISE_ENDPOINT, 'Failed to add to Splitwise. Please try again.'));
  } finally {
    setSplitWiseLoading(false);
  }
};


  const saveExpenseShares = () => {
    if (!editingExpenseId) return;

    // Remove old shares for this expense
    const filteredShares = expenseShares.filter(es => es.expense_id !== editingExpenseId);

    // Add new shares
    const newShares = editingExpenseShares.map(friendId => ({
      id: `${editingExpenseId}-${friendId}`,
      expense_id: editingExpenseId,
      friend_id: friendId,
      quantity: editingQuantities[friendId] || 1
    }));

    setExpenseShares([...filteredShares, ...newShares]);
    setEditingExpenseId(null);
    setEditingExpenseShares([]);
    setEditingQuantities({});
  };

  const cancelEditingExpense = () => {
    setEditingExpenseId(null);
    setEditingExpenseShares([]);
    setEditingQuantities({});
  };

  const saveBillAmount = () => {
    if (editedBillAmount && parseFloat(editedBillAmount) > 0) {
      setBillAmount(editedBillAmount);
      setIsEditingBillAmount(false);
    }
  };

  const cancelEditingBillAmount = () => {
    setEditedBillAmount(billAmount);
    setIsEditingBillAmount(false);
  };

  const calculateSplit = () => {
    if (friends.length === 0) {
      return { perPerson: {}, totalCalculated: 0, difference: 0 };
    }

    const perPerson = {};

    friends.forEach(friend => {
      perPerson[friend.id] = { name: friend.name, amount: 0, items: [] };
    });

    let totalExpenses = 0;
    expenses.forEach(expense => {
      const shares = expenseShares.filter(es => es.expense_id === expense.id);
      const totalQuantity = shares.reduce((sum, s) => sum + (s.quantity || 1), 0);

      if (shares.length > 0 && totalQuantity > 0) {
        shares.forEach(share => {
          if (perPerson[share.friend_id]) {
            const qty = share.quantity || 1;
            const friendCost = expense.cost * (qty / totalQuantity);
            perPerson[share.friend_id].amount += friendCost;

            let label = expense.dish_name;
            if (shares.length > 1) {
              label += qty > 1 ? ` (×${qty})` : ' (shared)';
            }
            perPerson[share.friend_id].items.push(label);
          }
        });
        totalExpenses += expense.cost;
      }
    });

    const discountAmount = discountType === 'percentage'
      ? (totalExpenses * toNum(discountValue) / 100)
      : toNum(discountValue);

    const afterDiscount = totalExpenses - discountAmount;
    const commonTotal = toNum(taxAmount) + toNum(serviceFee) + toNum(tips);
    const perPersonCommonCost = commonTotal / friends.length;

    const itemsSubtotal = totalExpenses;
    const totalWithCommonCosts = afterDiscount + commonTotal;

    friends.forEach(friend => {
      const friendItemTotal = perPerson[friend.id].amount;
      const friendProportion = itemsSubtotal > 0 ? friendItemTotal / itemsSubtotal : 1 / friends.length;
      const friendDiscount = discountAmount * friendProportion;

      perPerson[friend.id].amount = friendItemTotal - friendDiscount + perPersonCommonCost;
    });

    const totalCalculated = Object.values(perPerson).reduce((sum, person) => sum + person.amount, 0);
    const difference = toNum(billAmount) - totalCalculated;

    return { perPerson, totalCalculated, difference };
  };

  const { perPerson, totalCalculated, difference } = calculateSplit();

  const resetBill = () => {
    setBillAmount('');
    setCurrentBillId(null);
    setFriends([]);
    setExpenses([]);
    setExpenseShares([]);
    setNewFriendName('');
    setGroupCode('');
    setGroupCodeError('');
    setNewExpense({ dish_name: '', cost: '' });
    setSelectedFriends([]);
    setSelectedQuantities({});
    setTaxAmount('0');
    setServiceFee('0');
    setTips('0');
    setDiscountValue('0');
    setUploadError(null);
    setSplitwiseError(null);
    setEditingExpenseId(null);
    setEditingExpenseShares([]);
    setEditingQuantities({});
    setIsEditingBillAmount(false);
    setEditedBillAmount('');
  };

  // Load a previous bill from history so it can be viewed and edited
  const openBill = (bill) => {
    const d = bill.data;
    setCurrentBillId(bill.id);
    setBillAmount(d.billAmount ?? '');
    setFriends(d.friends ?? []);
    setExpenses(d.expenses ?? []);
    setExpenseShares(d.expenseShares ?? []);
    setTaxAmount(d.taxAmount ?? '0');
    setServiceFee(d.serviceFee ?? '0');
    setTips(d.tips ?? '0');
    setDiscountType(d.discountType ?? 'flat');
    setDiscountValue(d.discountValue ?? '0');

    setNewFriendName('');
    setGroupCode('');
    setGroupCodeError('');
    setNewExpense({ dish_name: '', cost: '' });
    setSelectedFriends([]);
    setSelectedQuantities({});
    setEditingExpenseId(null);
    setEditingExpenseShares([]);
    setEditingQuantities({});
    setIsEditingBillAmount(false);
    setUploadError(null);
    setSplitwiseError(null);
  };

  const deleteBill = (billId) => {
    if (!window.confirm('Delete this bill from your history?')) return;
    setHistory(prev => prev.filter(b => b.id !== billId));
  };

  // Small reusable +/- quantity stepper used in both "add expense" and "edit expense" flows.
  const QuantityStepper = ({ value, onDecrease, onIncrease }) => (
    <div className="flex items-center gap-1 bg-white/20 rounded-md px-1 py-0.5" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={onDecrease}
        className="w-5 h-5 flex items-center justify-center rounded hover:bg-white/30 transition-colors"
        aria-label="Decrease quantity"
      >
        <Minus className="w-3 h-3" />
      </button>
      <span className="text-sm font-semibold w-4 text-center">{value}</span>
      <button
        type="button"
        onClick={onIncrease}
        className="w-5 h-5 flex items-center justify-center rounded hover:bg-white/30 transition-colors"
        aria-label="Increase quantity"
      >
        <Plus className="w-3 h-3" />
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 py-8 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-8">
          <h1 onClick={() => resetBill()} className="text-4xl font-bold text-slate-800 mb-2 flex items-center justify-center gap-3">
            <ReceiptIndianRupee className="w-10 h-10 text-blue-600" />
            ShareFare
          </h1>
          <p className="text-slate-600">Split bills fairly among friends</p>
          {currentBillId && (
            <p className="text-xs text-slate-400 mt-1">Saved automatically. Tap ShareFare to go back to your bills.</p>
          )}
        </div>

        {!currentBillId ? (
          <div className="max-w-md mx-auto">
          <div className="bg-white rounded-xl shadow-lg p-8">
            <h2 className="text-2xl font-semibold text-slate-800 mb-4">Enter Bill Amount</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Total Bill Amount
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-4 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-lg"
                />
              </div>
              <button
                onClick={createBill}
                disabled={!billAmount || parseFloat(billAmount) <= 0}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-3 px-6 rounded-lg transition-colors"
              >
                Start Splitting Manually
              </button>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-300"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-white text-slate-500">or</span>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessing}
                  className="w-full bg-green-600 hover:bg-green-700 disabled:bg-orange-400 text-white font-semibold py-3 px-6 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Processing Bill...
                    </>
                  ) : (
                    <>
                      <ScanText className="w-5 h-5" />
                      Scan Bill
                    </>
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <ErrorNotice key={uploadError?.id} error={uploadError} onDismiss={() => setUploadError(null)} />
              </div>
            </div>
            </div>

            <div className="bg-white rounded-xl shadow-lg p-6 mt-6">
              <h2 className="text-lg font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <Clock className="w-5 h-5 text-blue-600" />
                Previous Bills
                {history.length > 0 && (
                  <span className="text-xs font-semibold bg-slate-100 text-slate-600 rounded-full px-2 py-0.5">{history.length}</span>
                )}
              </h2>
              {history.length === 0 ? (
                <p className="text-slate-500 text-sm text-center py-2">Your saved bills will show up here.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {history.map(bill => {
                    const amount = parseFloat(bill.data.billAmount);
                    const friendCount = bill.data.friends?.length ?? 0;
                    const itemCount = bill.data.expenses?.length ?? 0;
                    return (
                      <div key={bill.id} className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors">
                        <button
                          type="button"
                          onClick={() => openBill(bill)}
                          className="flex-1 min-w-0 text-left px-4 py-3"
                          title="Open and edit this bill"
                        >
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="font-semibold text-slate-800">
                              {Number.isFinite(amount) ? `₹ ${amount.toFixed(2)}` : 'Bill'}
                            </span>
                            <span className="text-xs text-slate-500 whitespace-nowrap">{formatBillDate(bill.updatedAt)}</span>
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {friendCount} {friendCount === 1 ? 'friend' : 'friends'} • {itemCount} {itemCount === 1 ? 'item' : 'items'}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteBill(bill.id)}
                          className="text-red-500 hover:text-red-700 transition-colors pr-4"
                          aria-label="Delete bill"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white rounded-xl shadow-lg p-6">
                <h2 className="text-xl font-semibold text-slate-800 mb-4 flex items-center gap-2">
                  <Users className="w-5 h-5 text-blue-600" />
                  Friends
                  <span
                    className="text-xs font-semibold bg-blue-100 text-blue-700 rounded-full px-2 py-0.5"
                    aria-label={`${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}`}
                  >
                    {friends.length}
                  </span>
                </h2>
                <div className="flex gap-2 mb-4">
                  <input
                    type="text"
                    value={newFriendName}
                    onChange={(e) => setNewFriendName(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && addFriend()}
                    placeholder="Friend's name"
                    className="flex-1 px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <button
                    onClick={addFriend}
                    className="bg-blue-600 hover:bg-blue-700 text-white p-2 rounded-lg transition-colors"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
                <div className="mb-4 p-3 border border-purple-300 rounded-lg bg-purple-50">
                  <div className="flex items-center gap-2 mb-2">
                    <Hash className="w-4 h-4 text-purple-600" />
                    <label className="text-sm font-medium">Or use a group code</label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={groupCode}
                      onChange={(e) => {
                        setGroupCode(e.target.value);
                        setGroupCodeError('');
                      }}
                      onKeyPress={(e) => e.key === 'Enter' && applyGroupCode()}
                      placeholder="Enter group code"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-sm"
                    />
                    <button
                      onClick={applyGroupCode}
                      className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 rounded-lg transition-colors font-medium text-sm whitespace-nowrap"
                    >
                      Apply
                    </button>
                  </div>
                  {groupCodeError && (
                    <p className="text-red-600 text-sm mt-2">{groupCodeError}</p>
                  )}
                </div>
                <div className="space-y-2">
                  {friends.map((friend, index) => (
                    <div key={friend.id} className="flex items-center justify-between bg-slate-50 px-4 py-3 rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full ${getFriendColor(index)} flex items-center justify-center text-white font-semibold shadow-md`}>
                          {getInitials(friend.name)}
                        </div>
                        <span className="font-medium text-slate-700">{friend.name}</span>
                      </div>
                      <button
                        onClick={() => removeFriend(friend.id)}
                        className="text-red-500 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {friends.length === 0 && (
                    <div className="text-slate-500 text-center py-4">
                      <p className="mb-2">No friends added yet</p>
                      {savedFriendNames.length > 0 && (
                        <div className="mt-3">
                          <p className="text-sm mb-2">Quick add from previous sessions:</p>
                          <div className="flex flex-wrap gap-2 justify-center">
                            {savedFriendNames.slice(0, 5).map((name, idx) => (
                              <button
                                key={idx}
                                onClick={() => {
                                  setNewFriendName(name);
                                }}
                                className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm hover:bg-blue-200 transition-colors"
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6">
                <h2 className="text-xl font-semibold text-slate-800 mb-4 flex items-center gap-2">
                  <ListChecks className="w-5 h-5 text-blue-600" />
                  Expenses
                </h2>
                <div className="space-y-4 mb-4">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newExpense.dish_name}
                      onChange={(e) => setNewExpense({ ...newExpense, dish_name: e.target.value })}
                      placeholder="Expense Name"
                      className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={newExpense.cost}
                      onChange={(e) => setNewExpense({ ...newExpense, cost: e.target.value })}
                      placeholder="Cost"
                      className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  {friends.length > 0 && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        Who ordered this? {selectedFriends.length > 1 && (
                          <span className="text-slate-400 font-normal">(set quantity per person if it's split unevenly)</span>
                        )}
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {friends.map((friend, index) => {
                          const isSelected = selectedFriends.includes(friend.id);
                          return (
                            <button
                              key={friend.id}
                              onClick={() => toggleFriendSelection(friend.id)}
                              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-between gap-2 ${isSelected
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                            >
                              <span className="flex items-center gap-2">
                                <div className={`w-6 h-6 rounded-full ${isSelected ? 'bg-white/20' : getFriendColor(index)} flex items-center justify-center text-xs font-semibold text-white`}>
                                  {getInitials(friend.name)}
                                </div>
                                {friend.name}
                              </span>
                              {isSelected && (
                                <QuantityStepper
                                  value={selectedQuantities[friend.id] || 1}
                                  onDecrease={() => updateSelectedQuantity(friend.id, -1)}
                                  onIncrease={() => updateSelectedQuantity(friend.id, 1)}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <button
                    onClick={addExpense}
                    disabled={!newExpense.dish_name || !newExpense.cost || selectedFriends.length === 0}
                    className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    Add Expense
                  </button>
                </div>
                <div className="space-y-2">
                  {expenses.map(expense => {
                    const sharesForExpense = expenseShares.filter(es => es.expense_id === expense.id);
                    const sharedByFriends = sharesForExpense
                      .map(es => ({ friend: friends.find(f => f.id === es.friend_id), quantity: es.quantity || 1 }))
                      .filter(entry => entry.friend);

                    const isEditing = editingExpenseId === expense.id;

                    return (
                      <div key={expense.id} className="bg-slate-50 px-4 py-3 rounded-lg">
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex-1">
                            <div className="font-medium text-slate-800">{expense.dish_name}</div>
                            <div className="text-sm text-slate-600 flex items-center gap-2 mt-1">
                              <span>₹ {expense.cost.toFixed(2)}</span>
                              {!isEditing && sharedByFriends.length > 0 && (
                                <>
                                  <span>•</span>
                                  <div className="flex items-center gap-1">
                                    {sharedByFriends.map(({ friend, quantity }) => {
                                      const friendIndex = friends.findIndex(f => f.id === friend.id);
                                      return (
                                        <div
                                          key={friend.id}
                                          className="relative"
                                          title={`${friend.name}${quantity > 1 ? ` ×${quantity}` : ''}`}
                                        >
                                          <div
                                            className={`w-6 h-6 rounded-full ${getFriendColor(friendIndex)} flex items-center justify-center text-xs font-semibold text-white border-2 border-white shadow-sm`}
                                          >
                                            {getInitials(friend.name)}
                                          </div>
                                          {quantity > 1 && (
                                            <span className="absolute -top-1.5 -right-1.5 bg-slate-800 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                                              {quantity}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </>
                              )}
                              {!isEditing && sharedByFriends.length === 0 && (
                                <>
                                  <span>•</span>
                                  <span className="text-orange-600 font-medium">Not assigned</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 ml-2">
                            {!isEditing && friends.length > 0 && (
                              <button
                                onClick={() => startEditingExpense(expense.id)}
                                className="text-blue-500 hover:text-blue-700 transition-colors"
                                title="Edit who shares this"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => removeExpense(expense.id)}
                              className="text-red-500 hover:text-red-700 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-3 pt-3 border-t border-slate-200">
                            <label className="block text-sm font-medium text-slate-700 mb-2">
                              Who shares this expense? {editingExpenseShares.length > 1 && (
                                <span className="text-slate-400 font-normal">(adjust quantity per person if uneven)</span>
                              )}
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                              {friends.map((friend, index) => {
                                const isIncluded = editingExpenseShares.includes(friend.id);
                                return (
                                  <button
                                    key={friend.id}
                                    onClick={() => toggleEditingFriend(friend.id)}
                                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-between gap-2 ${isIncluded
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                                      }`}
                                  >
                                    <span className="flex items-center gap-2">
                                      <div className={`w-6 h-6 rounded-full ${isIncluded ? 'bg-white/20' : getFriendColor(index)} flex items-center justify-center text-xs font-semibold text-white`}>
                                        {getInitials(friend.name)}
                                      </div>
                                      {friend.name}
                                    </span>
                                    {isIncluded && (
                                      <QuantityStepper
                                        value={editingQuantities[friend.id] || 1}
                                        onDecrease={() => updateEditingQuantity(friend.id, -1)}
                                        onIncrease={() => updateEditingQuantity(friend.id, 1)}
                                      />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={saveExpenseShares}
                                className="flex-1 bg-green-600 hover:bg-green-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                              >
                                <Check className="w-4 h-4" />
                                Save
                              </button>
                              <button
                                onClick={cancelEditingExpense}
                                className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                              >
                                <X className="w-4 h-4" />
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {expenses.length === 0 && (
                    <p className="text-slate-500 text-center py-4">No expenses added yet</p>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6">
                <h2 className="text-xl font-semibold text-slate-800 mb-4 flex items-center gap-2">
                  <ReceiptText className="w-5 h-5 text-blue-600" />
                  Common Costs
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Tax</label>
                    <input
                      type="number"
                      step="0.01"
                      value={taxAmount}
                      onChange={(e) => setTaxAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Service Fee</label>
                    <input
                      type="number"
                      step="0.01"
                      value={serviceFee}
                      onChange={(e) => setServiceFee(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Tips</label>
                    <input
                      type="number"
                      step="0.01"
                      value={tips}
                      onChange={(e) => setTips(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6">
                <h2 className="text-xl font-semibold text-slate-800 mb-4 flex items-center gap-2">
                  <BadgePercent className="w-5 h-5 text-blue-600" />
                  Discount
                </h2>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder="0.00"
                    className="flex-1 px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
                  >
                    <option value="flat">₹</option>
                    <option value="percentage">%</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="lg:col-span-1">
              <div className="bg-white rounded-xl shadow-lg p-6 sticky top-8">
                <h2 className="text-xl font-semibold text-slate-800 mb-4 flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-blue-600" />
                  Summary
                  <span className="text-xs font-semibold bg-slate-100 text-slate-600 rounded-full px-2 py-0.5">
                    {friends.length} {friends.length === 1 ? 'friend' : 'friends'}
                  </span>
                </h2>
                <div className="space-y-4">
                  <div className="pb-4 border-b border-slate-200">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-sm text-slate-600">Bill Amount:</span>
                      {!isEditingBillAmount && (
                        <span
                          onClick={() => setIsEditingBillAmount(true)}
                          className="font-semibold text-sm border-b-2 border-dotted border-blue-500 cursor-pointer hover:border-blue-700 transition-colors"
                          title="Click to edit bill amount"
                        >
                          ₹ {toNum(billAmount).toFixed(2)}
                        </span>
                      )}
                    </div>
                    {isEditingBillAmount && (
                      <div className="flex gap-2 items-center mb-3">
                        <input
                          type="number"
                          step="0.01"
                          value={editedBillAmount}
                          onChange={(e) => setEditedBillAmount(e.target.value)}
                          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                          autoFocus
                        />
                        <button
                          onClick={saveBillAmount}
                          className="bg-green-600 hover:bg-green-700 text-white p-2 rounded-lg transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={cancelEditingBillAmount}
                          className="bg-slate-200 hover:bg-slate-300 text-slate-700 p-2 rounded-lg transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    <div className="flex justify-between text-sm text-slate-600 mb-1">
                      <span>Calculated Total:</span>
                      <span className="font-semibold">₹ {totalCalculated.toFixed(2)}</span>
                    </div>
                    <div className={`flex justify-between text-sm font-semibold ${Math.abs(difference) < 0.01 ? 'text-green-600' : 'text-red-600'
                      }`}>
                      <span>Difference:</span>
                      <span>₹ {Math.abs(difference).toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {Object.values(perPerson).map((person, index) => (
                      <div key={person.name} className="bg-slate-50 rounded-lg p-4">
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-2">
                            <div className={`w-8 h-8 rounded-full ${getFriendColor(index)} flex items-center justify-center text-white font-semibold text-sm shadow-md`}>
                              {getInitials(person.name)}
                            </div>
                            <span className="font-semibold text-slate-800">{person.name}</span>
                          </div>
                          <span className="text-lg font-bold text-blue-600">₹ {person.amount.toFixed(2)}</span>
                        </div>
                        {person.items.length > 0 && (
                          <div className="text-xs text-slate-600 space-y-1 ml-10">
                            {person.items.map((item, idx) => (
                              <div key={idx}>• {item}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    {friends.length === 0 && (
                      <p className="text-slate-500 text-center py-4">Add friends to see split</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <button
                      onClick={shareOnWhatsApp}
                      disabled={friends.length === 0}
                      className="w-full bg-green-600 hover:bg-green-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <Send className="w-4 h-4" />
                      Share on WhatsApp
                    </button>
                    <button
                      onClick={sendToSplitwise}
                      disabled={friends.length === 0 || splitwiseLoading}
                      className="w-full bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      {splitwiseLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Syncing...
                        </>
                      ) : (
                        <>
                          <ExternalLink className="w-4 h-4" />
                          Add to Splitwise
                        </>
                      )}
                    </button>
                    <ErrorNotice key={splitwiseError?.id} error={splitwiseError} onDismiss={() => setSplitwiseError(null)} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}