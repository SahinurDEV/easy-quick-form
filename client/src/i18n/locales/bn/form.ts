import type en from '../en/form';
import type { TranslationOf } from '../../translate';

/** বাংলা: পাবলিক ফর্ম পেজের সব লেখা। কী-গুলো en/form.ts-এর সাথে হুবহু মিলতে হবে। */
const form: TranslationOf<typeof en> = {
  // The form page
  'form.submit': 'জমা দিন',
  'form.next': 'পরবর্তী',
  'form.back': 'পূর্ববর্তী',
  'form.clear': 'ফর্ম খালি করুন',
  'form.clearTitle': 'ফর্ম খালি করবেন?',
  'form.clearDescription':
    'আপনি কি নিশ্চিত যে ফর্মটি খালি করতে চান? এই ফর্মে এ পর্যন্ত যা লিখেছেন সব স্থায়ীভাবে মুছে যাবে, আর ফিরিয়ে আনা যাবে না।',
  'form.clearConfirm': 'হ্যাঁ, খালি করুন',
  'form.cancel': 'বাতিল',
  'form.loading': 'লোড হচ্ছে',
  'form.step': 'ধাপ {{current}} / {{total}}',
  'form.progress': 'অগ্রগতি',
  'form.required': '* আবশ্যক',
  'form.nextStep': 'পরবর্তী ধাপ',
  'form.nextStepNamed': 'পরবর্তী ধাপ: {{title}}',
  'form.conditional': 'শর্ত পূরণ হলেই কেবল দেখানো হবে',

  // Messages of the form page
  'form.error.required': 'অনুগ্রহ করে সব আবশ্যক ঘর পূরণ করুন',
  'form.error.requiredHere': 'এগিয়ে যাওয়ার আগে এই প্রশ্নের উত্তর দিতে হবে।',
  'form.error.uploading': 'ফাইল আপলোড শেষ হওয়া পর্যন্ত অপেক্ষা করুন',
  'form.error.submit': 'ফর্ম জমা দেওয়া যায়নি',
  'form.error.rateLimit':
    'এই নেটওয়ার্ক থেকে অনেক বেশি উত্তর জমা পড়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
  'form.error.filesUnavailable':
    'সংযুক্ত এক বা একাধিক ফাইল আর পাওয়া যাচ্ছে না। অনুগ্রহ করে আবার আপলোড করুন।',
  'form.turnstile.first': 'আগে “আমি মানুষ” যাচাইটি সম্পন্ন করুন',
  'form.turnstile.notLoaded':
    '“আমি মানুষ” যাচাইটি লোড করা যায়নি। অনুগ্রহ করে পেজটি রিলোড করুন।',
  'form.turnstile.blocked':
    '“আমি মানুষ” যাচাইটি লোড করা যায়নি। ইন্টারনেট সংযোগ দেখুন, এই পেজের জন্য কনটেন্ট ব্লকার বন্ধ করুন এবং পেজটি রিলোড করুন।',
  'form.turnstile.failed':
    '“আমি মানুষ” যাচাইটি সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
  'form.turnstile.unavailable':
    '“আমি মানুষ” যাচাইটি এই মুহূর্তে নিশ্চিত করা যায়নি। আপনার উত্তর পাঠানো হয়নি। একটু পরে আবার চেষ্টা করুন।',

  // After submitting, and a closed form
  'form.thankYou': 'আপনার উত্তর জমা হয়েছে।',
  'form.redirecting': 'ধন্যবাদ। আপনাকে {{host}}-এ নিয়ে যাওয়া হচ্ছে…',
  'form.continueNow': 'এখনই যান',
  'form.submitAnother': 'আরেকটি উত্তর জমা দিন',
  'form.closed': 'এই ফর্মে আর উত্তর নেওয়া হচ্ছে না',

  // Questions
  'field.singleLine': 'এক লাইনের লেখা',
  'field.number': 'সংখ্যা',
  'field.multiLine': 'একাধিক লাইনের লেখা...',
  'field.select': 'একটি অপশন বেছে নিন...',
  'field.search': 'অপশন খুঁজুন...',
  'field.noOption': 'কোনো অপশন পাওয়া যায়নি।',
  'field.pickDate': 'তারিখ বেছে নিন',
  'field.pickDateRange': 'তারিখের সীমা বেছে নিন',
  'calendar.previousMonth': 'আগের মাসে যান',
  'calendar.nextMonth': 'পরের মাসে যান',
  'calendar.month': 'মাস: ',
  'calendar.year': 'বছর: ',

  // File upload question
  'upload.choose_one': 'ফাইল বেছে নিন',
  'upload.choose_other': 'ফাইল বেছে নিন',
  'upload.hint': '{{types}} · সর্বোচ্চ {{size}} MB',
  'upload.hintMany':
    '{{types}} · প্রতিটি সর্বোচ্চ {{size}} MB · সর্বোচ্চ {{count}}টি ফাইল',
  'upload.uploading': 'আপলোড হচ্ছে…',
  'upload.remove': '{{name}} সরান',
  'upload.tooMany_one': 'এখানে সর্বোচ্চ {{count}}টি ফাইল যুক্ত করা যাবে',
  'upload.tooMany_other': 'এখানে সর্বোচ্চ {{count}}টি ফাইল যুক্ত করা যাবে',
  'upload.notAllowed': '"{{name}}" অনুমোদিত ধরনের ফাইল নয় ({{types}})',
  'upload.empty': '"{{name}}" ফাইলটি খালি',
  'upload.tooLarge': '"{{name}}" ফাইলটি {{size}} MB-এর চেয়ে বড়',
  'upload.failed': '"{{name}}" আপলোড করা যায়নি। {{reason}}',
  'upload.reason.retry': 'অনুগ্রহ করে আবার চেষ্টা করুন।',
  'upload.reason.tooLarge': 'ফাইলটি অনেক বড়। সর্বোচ্চ সীমা {{size}} MB।',
  'upload.reason.type': 'এই ধরনের ফাইল এখানে দেওয়া যাবে না।',
  'upload.reason.empty': 'ফাইলটি খালি।',
  'upload.reason.rateLimit':
    'এই নেটওয়ার্ক থেকে অনেক বেশি ফাইল আপলোড হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
  'upload.reason.unavailable':
    'ফাইল আপলোড সাময়িকভাবে বন্ধ আছে। পরে আবার চেষ্টা করুন।',
  'upload.reason.closed': 'এই ফর্মে আর উত্তর নেওয়া হচ্ছে না।',

  // Rich text answer
  'editor.placeholder': 'কিছু লিখুন …',
  'editor.undo': 'আনডু',
  'editor.redo': 'রিডু',
  'editor.textStyle': 'লেখার স্টাইল',
  'editor.paragraph': 'অনুচ্ছেদ',
  'editor.heading': 'শিরোনাম {{level}}',
  'editor.bold': 'বোল্ড',
  'editor.italic': 'ইটালিক',
  'editor.underline': 'আন্ডারলাইন',
  'editor.strikethrough': 'স্ট্রাইকথ্রু',
  'editor.blockquote': 'উদ্ধৃতি',
  'editor.code': 'কোড',
  'editor.codeBlock': 'কোড ব্লক',
  'editor.bulletList': 'বুলেট তালিকা',
  'editor.orderedList': 'সংখ্যাযুক্ত তালিকা',
  'editor.horizontalLine': 'অনুভূমিক রেখা',
  'editor.clearFormatting': 'ফরম্যাটিং মুছুন',

  // Shared pieces
  'theme.toggle': 'থিম বদলান',
  'theme.light': 'লাইট',
  'theme.dark': 'ডার্ক',
  'theme.system': 'সিস্টেম',
  'dialog.close': 'বন্ধ করুন',
  'error.notFound': 'পেজটি পাওয়া যায়নি',
  'error.goHome': 'হোমে ফিরে যান',
  'error.generic':
    'দুঃখিত! কিছু একটা সমস্যা হয়েছে। পেজটি রিফ্রেশ করুন অথবা পরে আবার চেষ্টা করুন।',
  'error.image': 'ত্রুটি',
};

export default form;
