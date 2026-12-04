(function (root, factory) {
  var airports = factory();
  if (typeof module === 'object' && module.exports) module.exports = airports;
  if (root) root.AIRPORTS = airports;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Fixture only. Release builds must resolve airports through the airport-resolver service.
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
    { code: 'FRA', ar: 'فرانكفورت', aliases: [], popular: '' }
  ];
});
