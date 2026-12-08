(function (root, factory) {
  var airports = factory();
  if (typeof module === 'object' && module.exports) module.exports = airports;
  if (root) root.AIRPORTS = airports;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Instant shortlist (popular routes + free-text understanding). Every other airport comes from the
  // airport-resolver service through /api/public/website-chat/airports (see airport-search.js).
  return [
    { code: 'CAI', ar: 'القاهرة', city: 'cairo', aliases: ['القاهره', 'مطار القاهرة', 'كايرو'], popular: 'from' },
    { code: 'SPX', ar: 'سفنكس', city: 'cairo', aliases: ['مطار سفنكس', 'الجيزة', 'الجيزه'], popular: '' },
    { code: 'HBE', ar: 'الإسكندرية', aliases: ['الاسكندريه', 'الإسكندرية', 'برج العرب'], popular: 'from' },
    { code: 'SSH', ar: 'شرم الشيخ', aliases: ['شرم'], popular: 'from' },
    { code: 'HRG', ar: 'الغردقة', aliases: ['الغردقه'], popular: 'from' },
    { code: 'LXR', ar: 'الأقصر', aliases: ['الاقصر'], popular: 'from' },
    { code: 'ASW', ar: 'أسوان', aliases: ['اسوان'], popular: 'from' },
    { code: 'JED', ar: 'جدة', city: 'jeddah', aliases: ['جده'], popular: 'to' },
    { code: 'MED', ar: 'المدينة المنورة', city: 'jeddah', aliases: ['المدينه المنوره', 'المدينة'], popular: 'to' },
    { code: 'RUH', ar: 'الرياض', aliases: [], popular: 'to' },
    { code: 'DMM', ar: 'الدمام', aliases: [], popular: 'to' },
    { code: 'DXB', ar: 'دبي', aliases: [], popular: 'to' },
    { code: 'AUH', ar: 'أبوظبي', aliases: ['ابوظبي', 'أبو ظبي', 'ابو ظبي'], popular: 'to' },
    { code: 'KWI', ar: 'الكويت', aliases: [], popular: 'to' },
    { code: 'DOH', ar: 'الدوحة', aliases: ['الدوحه'], popular: 'to' },
    { code: 'IST', ar: 'إسطنبول', aliases: ['اسطنبول'], popular: 'to' },
    { code: 'LHR', ar: 'لندن', aliases: [], popular: '' },
    { code: 'CDG', ar: 'باريس', aliases: [], popular: '' },
    { code: 'FCO', ar: 'روما', aliases: [], popular: '' },
    { code: 'AMM', ar: 'عمّان', aliases: ['عمان', 'عمّان الأردن'], popular: '' },
    { code: 'BEY', ar: 'بيروت', aliases: [], popular: '' },
    { code: 'MCT', ar: 'مسقط', aliases: [], popular: '' },
    { code: 'BAH', ar: 'البحرين', aliases: ['منامه', 'المنامة'], popular: '' },
    { code: 'BGW', ar: 'بغداد', aliases: [], popular: '' },
    { code: 'TUN', ar: 'تونس', aliases: [], popular: '' },
    { code: 'CMN', ar: 'الدار البيضاء', aliases: ['كازابلانكا'], popular: '' },
    { code: 'ATH', ar: 'أثينا', aliases: ['اثينا'], popular: '' },
    { code: 'MXP', ar: 'ميلانو', aliases: ['ميلان'], popular: '' },
    { code: 'FRA', ar: 'فرانكفورت', aliases: [], popular: '' },
    { code: 'ELQ', ar: 'القصيم', aliases: ['قصيم', 'بريدة', 'بريده'], popular: '' },
    { code: 'TUU', ar: 'تبوك', aliases: [], popular: '' },
    { code: 'AHB', ar: 'أبها', aliases: ['ابها'], popular: '' },
    { code: 'TIF', ar: 'الطائف', aliases: ['الطايف'], popular: '' },
    { code: 'GIZ', ar: 'جازان', aliases: ['جيزان'], popular: '' },
    { code: 'EAM', ar: 'نجران', aliases: [], popular: '' },
    { code: 'HAS', ar: 'حائل', aliases: ['حايل'], popular: '' },
    { code: 'YNB', ar: 'ينبع', aliases: [], popular: '' },
    { code: 'AJF', ar: 'الجوف', aliases: ['سكاكا'], popular: '' },
    { code: 'ABT', ar: 'الباحة', aliases: ['الباحه'], popular: '' },
    { code: 'RAE', ar: 'عرعر', aliases: [], popular: '' },
    { code: 'ATZ', ar: 'أسيوط', aliases: ['اسيوط'], popular: '' },
    { code: 'HMB', ar: 'سوهاج', aliases: [], popular: '' },
    { code: 'RMF', ar: 'مرسى علم', aliases: ['مرسي علم'], popular: '' },
    { code: 'MUH', ar: 'مرسى مطروح', aliases: ['مرسي مطروح'], popular: '' },
    { code: 'SHJ', ar: 'الشارقة', aliases: ['الشارقه'], popular: '' },
    { code: 'SLL', ar: 'صلالة', aliases: ['صلاله'], popular: '' }
  ];
});
