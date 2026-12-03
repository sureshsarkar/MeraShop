import { useSelector } from 'react-redux';

// Lightweight UI translations: navigation and the main shopkeeper actions. Anything not listed falls back to English.
const hi = {
  Dashboard: 'डैशबोर्ड',
  'New Order': 'नया ऑर्डर',
  Orders: 'ऑर्डर',
  Products: 'प्रोडक्ट',
  Categories: 'श्रेणियाँ',
  Inventory: 'स्टॉक',
  Purchases: 'खरीद',
  Suppliers: 'सप्लायर',
  Customers: 'ग्राहक',
  Udhaar: 'उधार',
  Expenses: 'खर्चे',
  Reports: 'रिपोर्ट',
  Notifications: 'सूचनाएँ',
  Staff: 'स्टाफ',
  Settings: 'सेटिंग्स',
  Profile: 'प्रोफ़ाइल',
  'Sign out': 'लॉग आउट',
  'Sign in': 'लॉग इन',
  Save: 'सेव करें',
  Cancel: 'रद्द करें',
  Search: 'खोजें',
  Add: 'जोड़ें',
  Edit: 'बदलें',
  Delete: 'हटाएँ',
  Total: 'कुल',
  Subtotal: 'उप-योग',
  Discount: 'छूट',
  Paid: 'चुकाया',
  Due: 'बकाया',
  'Confirm Order': 'ऑर्डर पक्का करें',
  'Speak your order': 'बोलकर ऑर्डर लिखवाएँ',
  'Start speaking': 'बोलना शुरू करें',
  'Stop': 'रोकें',
  'Today': 'आज',
  'Low stock': 'कम स्टॉक',
  'Out of stock': 'स्टॉक खत्म',
  'Your Shop. Your Business. One Smart Solution.': 'आपकी दुकान। आपका बिज़नेस। एक स्मार्ट समाधान।',
};

const dictionaries = { hi };

export function translate(lang, text) {
  return dictionaries[lang]?.[text] || text;
}

export function useT() {
  const lang = useSelector((s) => s.auth.settings?.language?.ui || 'en');
  return (text) => translate(lang, text);
}
