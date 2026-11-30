const https = require('https');

// Valid category slugs in DB
const VALID_CATEGORY_SLUGS = [
    'accounting-finance',
    'manual-labor',
    'drivers',
    'technicians-craftsmen',
    'security',
    'sales',
    'customer-service',
    'it-software',
    'engineering',
    'medical-pharma',
    'education-teaching',
    'management-hr',
    'marketing-advertising',
    'legal',
    'hospitality-food'
];

// Normalize common AI-hallucinated category slug variations
const CATEGORY_SLUG_ALIASES = {
    'services': 'manual-labor',
    'cleaning': 'manual-labor',
    'warehouse': 'manual-labor',
    'production': 'manual-labor',
    'workers': 'manual-labor',
    'technicians-and-craftsmen': 'technicians-craftsmen',
    'technicians': 'technicians-craftsmen',
    'maintenance': 'technicians-craftsmen',
    'driver': 'drivers',
    'delivery': 'drivers',
    'accounting': 'accounting-finance',
    'finance': 'accounting-finance',
    'hr': 'management-hr',
    'management': 'management-hr',
    'marketing': 'marketing-advertising',
    'it': 'it-software',
    'software': 'it-software',
    'medical': 'medical-pharma',
    'pharma': 'medical-pharma',
    'education': 'education-teaching',
    'teaching': 'education-teaching',
    'hospitality': 'hospitality-food',
    'food': 'hospitality-food',
    'restaurants': 'hospitality-food',
    'law': 'legal'
};

// Map Egyptian cities/districts to governorate slugs
const CITY_TO_GOV_MAP = [
    { slug: 'alexandria', name: 'الإسكندرية', keywords: ['الإسكندرية', 'الاسكندرية', 'إسكندرية', 'اسكندرية', 'برج العرب', 'سموحة', 'سيدي جابر', 'سيدي بشر', 'العجمي', 'المندرة', 'ميامي', 'المنتزه', 'العامرية', 'محرم بك', 'كرموز', 'مينا البصل', 'الورديان', 'الهانوفيل', 'البيطاش', 'باكوس', 'سان ستيفانو', 'جليم', 'لوران', 'فيكتوريا', 'كامب شيزار', 'الشاطبي', 'المنشية', 'بحري', 'أبو قير', 'ابو قير', 'كفر عبده', 'رشدي', 'السيوف', 'العصافرة'] },
    { slug: 'giza', name: 'الجيزة', keywords: ['الجيزة', '6 أكتوبر', 'أكتوبر', 'اكتوبر', 'الشيخ زايد', 'زايد', 'الهرم', 'فيصل', 'الدقي', 'المهندسين', 'إمبابة', 'امبابة', 'الوراق', 'العجوزة', 'حدائق الأهرام', 'حدائق الاهرام', 'أبو رواش', 'ابو رواش', 'البدرشين', 'العياط', 'الصف', 'أوسيم', 'كرداسة', 'الحوامدية'] },
    { slug: 'sharqia', name: 'الشرقية', keywords: ['الشرقية', 'العاشر من رمضان', 'العاشر', 'الزقازيق', 'بلبيس', 'منيا القمح', 'فاقوس', 'أبو حماد', 'الصالحية'] },
    { slug: 'qalyubia', name: 'القليوبية', keywords: ['القليوبية', 'العبور', 'شبرا الخيمة', 'بنها', 'قليوب', 'الخانكة', 'أبو زعبل', 'طوخ', 'قها', 'بهتيم', 'مسطرد'] },
    { slug: 'monufia', name: 'المنوفية', keywords: ['المنوفية', 'مدينة السادات', 'السادات', 'شبين الكوم', 'قويسنا', 'منوف', 'أشمون', 'الباجور', 'بركة السبع', 'تلا'] },
    { slug: 'dakahlia', name: 'الدقهلية', keywords: ['الدقهلية', 'المنصورة', 'طلخا', 'ميت غمر', 'السنبلاوين', 'جمصة', 'دكرنس', 'بلقاس', 'أجا'] },
    { slug: 'gharbia', name: 'الغربية', keywords: ['الغربية', 'طنطا', 'المحلة الكبرى', 'المحلة', 'كفر الزيات', 'زفتى', 'سمنود'] },
    { slug: 'beheira', name: 'البحيرة', keywords: ['البحيرة', 'دمنهور', 'كفر الدوار', 'إيتاي البارود', 'وادي النطرون', 'النوبارية', 'رشيد', 'إدكو', 'أبو المطامير'] },
    { slug: 'kafr-el-sheikh', name: 'كفر الشيخ', keywords: ['كفر الشيخ', 'دسوق', 'فوه', 'مطوبس', 'الحامول', 'بلطيم'] },
    { slug: 'damietta', name: 'دمياط', keywords: ['دمياط', 'دمياط الجديدة', 'رأس البر', 'فارسكور', 'الزرقا'] },
    { slug: 'port-said', name: 'بورسعيد', keywords: ['بورسعيد', 'بورفؤاد'] },
    { slug: 'ismailia', name: 'الإسماعيلية', keywords: ['الإسماعيلية', 'الاسماعيلية', 'فايد', 'القنطرة'] },
    { slug: 'suez', name: 'السويس', keywords: ['السويس', 'العين السخنة', 'عتاقة', 'الأدبية'] },
    { slug: 'faiyum', name: 'الفيوم', keywords: ['الفيوم', 'طامية', 'سنورس', 'كوم أوشيم'] },
    { slug: 'beni-suef', name: 'بني سويف', keywords: ['بني سويف', 'بنى سويف', 'الواسطى', 'بياض العرب'] },
    { slug: 'minya', name: 'المنيا', keywords: ['المنيا', 'ملوي', 'سمالوط', 'بني مزار'] },
    { slug: 'assiut', name: 'أسيوط', keywords: ['أسيوط', 'اسيوط', 'أسيوط الجديدة'] },
    { slug: 'sohag', name: 'سوهاج', keywords: ['سوهاج', 'أخميم', 'جرجا', 'طهطا'] },
    { slug: 'qena', name: 'قنا', keywords: ['قنا', 'نجع حمادي', 'قفط'] },
    { slug: 'luxor', name: 'الأقصر', keywords: ['الأقصر', 'الاقصر'] },
    { slug: 'aswan', name: 'أسوان', keywords: ['أسوان', 'اسوان'] },
    { slug: 'red-sea', name: 'البحر الأحمر', keywords: ['البحر الأحمر', 'الغردقة', 'مرسى علم', 'سفاجا', 'القصير', 'الجونة'] },
    { slug: 'new-valley', name: 'الوادي الجديد', keywords: ['الوادي الجديد', 'الخارجة', 'الداخلة'] },
    { slug: 'matrouh', name: 'مطروح', keywords: ['مطروح', 'مرسى مطروح', 'العلمين', 'الساحل الشمالي', 'سيدي عبد الرحمن'] },
    { slug: 'north-sinai', name: 'شمال سيناء', keywords: ['شمال سيناء', 'العريش', 'بئر العبد'] },
    { slug: 'south-sinai', name: 'جنوب سيناء', keywords: ['جنوب سيناء', 'شرم الشيخ', 'دهب', 'نويبع', 'الطور'] },
    { slug: 'cairo', name: 'القاهرة', keywords: ['القاهرة', 'القاهرة الجديدة', 'التجمع', 'مدينة نصر', 'المعادي', 'حلوان', 'المقطم', 'مصر الجديدة', 'النزهة', 'شيراتون', 'جسر السويس', 'عين شمس', 'المطرية', 'شبرا مصر', 'روض الفرج', 'الزمالك', 'وسط البلد', 'رمسيس', 'العباسية', 'الزيتون', 'حدائق القبة', 'المرج', 'السلام', 'بدر', 'الشروق', 'العاصمة الإدارية', 'القطامية', '15 مايو', 'طره', 'دار السلام', 'البساتين', 'السيدة زينب', 'المنيل'] }
];

class AiService {
    constructor() {
        this.apiKey = process.env.GEMINI_API_KEY;
        // Fast, high-quota Vision models first, with fallback chain if a model hits 429/503
        this.fallbackModels = [
            'gemini-3.5-flash-lite',
            'gemini-flash-lite-latest',
            'gemini-3-flash-preview',
            'gemini-flash-latest'
        ];
        if (process.env.GEMINI_MODEL && !this.fallbackModels.includes(process.env.GEMINI_MODEL)) {
            this.fallbackModels.unshift(process.env.GEMINI_MODEL);
        }
    }

    _fetchImageBase64(url) {
        return new Promise((resolve) => {
            try {
                const req = https.get(url, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    },
                    timeout: 8000
                }, (res) => {
                    if (res.statusCode !== 200) {
                        return resolve(null);
                    }
                    const contentType = (res.headers['content-type'] || 'image/jpeg').split(';')[0].trim();
                    const mimeType = contentType.startsWith('image/') ? contentType : 'image/jpeg';
                    const chunks = [];
                    res.on('data', (chunk) => chunks.push(chunk));
                    res.on('end', () => {
                        const buffer = Buffer.concat(chunks);
                        if (buffer.length === 0) return resolve(null);
                        resolve({ base64: buffer.toString('base64'), mimeType });
                    });
                });
                req.on('error', () => resolve(null));
                req.on('timeout', () => { req.destroy(); resolve(null); });
            } catch (e) {
                resolve(null);
            }
        });
    }

    async getApiKey() {
        try {
            const { Setting } = require('../models');
            const setting = await Setting.findOne({ where: { key: 'gemini_api_key' } });
            if (setting && setting.value && setting.value.trim() !== '') {
                return setting.value.trim();
            }
        } catch (e) {}
        if (this.apiKey && this.apiKey.trim() !== '' && this.apiKey !== 'your-gemini-api-key') {
            return this.apiKey.trim();
        }
        return null;
    }

    normalizeCategorySlug(rawSlug, titleAndDesc = '') {
        if (rawSlug) {
            const cleaned = String(rawSlug).trim().toLowerCase();
            if (VALID_CATEGORY_SLUGS.includes(cleaned)) return cleaned;
            if (CATEGORY_SLUG_ALIASES[cleaned]) return CATEGORY_SLUG_ALIASES[cleaned];
        }
        return this.detectCategoryFromText(titleAndDesc);
    }

    detectCategoryFromText(text = '') {
        const lower = String(text || '').toLowerCase();
        const catKeywords = [
            { slug: 'drivers', words: ['سائق', 'سواق', 'درجة أولى', 'درجة ثانية', 'درجة ثالثة', 'رخصة مهنية', 'رخصة خاصة', 'كلارك', 'فورك ليفت', 'مندوب توصيل', 'تروسيكل', 'دليفري', 'نقل ثقيل', 'حركة وسائقين'] },
            { slug: 'accounting-finance', words: ['محاسب', 'حسابات', 'مالي', 'كاشير', 'مراجع مالي', 'أمين خزينة'] },
            { slug: 'security', words: ['فرد أمن', 'فرده أمن', 'أمن وحراسة', 'مشرف أمن', 'حراسة', 'سكيورتي', 'بوابات'] },
            { slug: 'customer-service', words: ['خدمة عملاء', 'كول سنتر', 'call center', 'تلي سيلز', 'دعم فني'] },
            { slug: 'sales', words: ['مبيعات', 'سيلز', 'sales', 'بائع', 'بائعة', 'مندوب مبيعات', 'مسؤول مبيعات', 'منسق مبيعات', 'مسؤولة مبيعات'] },
            { slug: 'technicians-craftsmen', words: ['فني', 'كهربائي', 'ميكانيكي', 'لحام', 'براد', 'خراط', 'صيانة', 'سباك', 'نجار', 'ألوميتال', 'الوميتال', 'تبريد وتكييف', 'تكييف', 'نقاش', 'حداد'] },
            { slug: 'it-software', words: ['مبرمج', 'مطور', 'شبكات', 'برمجة', 'دعم it', 'software', 'developer', 'سوشيال ميديا'] },
            { slug: 'engineering', words: ['مهندس', 'مهندسة', 'هندسة', 'معماري', 'مدني', 'ميكانيكا', 'إنتاج'] },
            { slug: 'hospitality-food', words: ['شيف', 'مساعد شيف', 'ويتر', 'باريستا', 'طباخ', 'كابتن صالة', 'عامل مطبخ', 'استيوارد', 'هاوس كيبينج', 'فنادق', 'مطعم', 'كافيه', 'حلواني'] },
            { slug: 'medical-pharma', words: ['صيدلي', 'مساعد صيدلي', 'تمريض', 'ممرض', 'ممرضة', 'طبيب', 'دكتور', 'معمل', 'تحاليل', 'أشعة', 'عيادة', 'مركز طبي'] },
            { slug: 'education-teaching', words: ['مدرس', 'مدرسة', 'معلم', 'معلمة', 'حضانة', 'مدرب', 'محاضر'] },
            { slug: 'management-hr', words: ['موارد بشرية', 'hr', 'إدارة', 'مدير مكتب', 'سكرتير', 'سكرتيرة', 'أوفيس مانجر', 'مشرف', 'إداري'] },
            { slug: 'marketing-advertising', words: ['تسويق', 'دعاية', 'إعلان', 'مصمم جرافيك', 'جرافيك', 'مونتاج', 'ماركتنج'] },
            { slug: 'legal', words: ['محامي', 'محامية', 'شؤون قانونية', 'قانون'] },
            { slug: 'manual-labor', words: ['عمال', 'عامل', 'إنتاج', 'تعبئة', 'تغليف', 'نظافة', 'مخازن', 'عتالة', 'شيال', 'خدمات', 'بوفيه', 'أوفيس بوي'] }
        ];
        for (const c of catKeywords) {
            if (c.words.some(w => lower.includes(w))) {
                return c.slug;
            }
        }
        return 'manual-labor';
    }

    detectGovernorateFromText(text = '') {
        const str = String(text || '');
        for (const g of CITY_TO_GOV_MAP) {
            for (const kw of g.keywords) {
                if (str.includes(kw)) {
                    return {
                        governorate: g.name,
                        suggested_governorate_slug: g.slug,
                        city: kw !== g.name ? kw : null
                    };
                }
            }
        }
        return null;
    }

    /**
     * Extracts structured job data from raw Telegram text & image
     */
    async extractJobData(rawText, imageUrl = null, meta = {}) {
        const effectiveKey = await this.getApiKey();

        if (effectiveKey && effectiveKey.trim() !== '' && effectiveKey !== 'your-gemini-api-key') {
            try {
                const aiResult = await this._callGeminiWithFallback(rawText, imageUrl, meta, effectiveKey);
                if (aiResult) {
                    const combinedText = `${aiResult.title || ''} ${aiResult.description || ''} ${aiResult.requirements || ''} ${rawText || ''}`;
                    aiResult.suggested_category_slug = this.normalizeCategorySlug(aiResult.suggested_category_slug, combinedText);

                    const locationText = `${aiResult.governorate || ''} ${aiResult.city || ''} ${aiResult.description || ''} ${rawText || ''}`;
                    const detectedLoc = this.detectGovernorateFromText(locationText);
                    if (detectedLoc) {
                        aiResult.suggested_governorate_slug = detectedLoc.suggested_governorate_slug;
                        if (!aiResult.governorate || aiResult.governorate === 'غير محدد') {
                            aiResult.governorate = detectedLoc.governorate;
                        }
                        if (!aiResult.city && detectedLoc.city) {
                            aiResult.city = detectedLoc.city;
                        }
                    }

                    aiResult._isFallback = false;
                    return aiResult;
                }
            } catch (error) {
                console.warn(`⚠️ [AI Service] All Gemini models failed (${error.message}).`);
            }
        }

        const fb = this.fallbackExtraction(rawText, imageUrl, meta);
        fb._isFallback = true;
        return fb;
    }

    async _callGeminiWithFallback(rawText, imageUrl, meta, apiKey) {
        let imagePayload = null;
        if (imageUrl) {
            imagePayload = await this._fetchImageBase64(imageUrl);
        }

        const startIdx = meta.modelOffset ? (meta.modelOffset % this.fallbackModels.length) : 0;
        const orderedModels = [
            ...this.fallbackModels.slice(startIdx),
            ...this.fallbackModels.slice(0, startIdx)
        ];

        let lastError = null;
        for (const model of orderedModels) {
            try {
                return await this._callSingleGeminiModel(rawText, imagePayload, apiKey, model);
            } catch (err) {
                lastError = err;
                console.warn(`⚠️ [AI Service] Model ${model} failed: ${err.message}`);
            }
        }
        throw lastError || new Error('All Gemini models failed');
    }

    _callSingleGeminiModel(rawText, imagePayload, apiKey, targetModel) {
        const prompt = `أنت مسؤول توظيف ذكي في منصة "فرصة" المصرية.
مهمتك قراءة وفهم ${imagePayload ? 'صورة إعلان الوظيفة المرفقة بالكامل بدقة عالية (Vision OCR)' : 'نص الوظيفة التالي'}:
1. استخرج المسمى الوظيفي الصريح النظيف (مثال: "سائق رخصة ثانية"، "محاسب عام"، "مندوب مبيعات"، "عامل إنتاج وتعبئة"، "فني صيانة كهرباء"). ممنوع كتابة "إعلان مصور" أو أرقام منشورات أو أسماء قنوات.
2. استخرج اسم الشركة أو جهة العمل (إذا لم يُذكر اكتب: "شركة معلنة").
3. اكتب ملخصاً منظماً لتفاصيل الوظيفة والشروط والمزايا والرواتب وأرقام التواصل في "description".
4. استخرج المحافظة المصرية الصحيحة في "governorate" و"suggested_governorate_slug". انتبه: إذا ذُكر اسم منطقة أو مدينة بدون اسم المحافظة (مثل: برج العرب/العجمي/سموحة/سيدي بشر -> الإسكندرية "alexandria"، 6 أكتوبر/الهرم/فيصل/الدقي -> الجيزة "giza"، العاشر من رمضان -> الشرقية "sharqia"، العبور/بنها/شبرا الخيمة -> القليوبية "qalyubia"، السادات -> المنوفية "monufia") استنتج المحافظة بدقة ولا تكتب "القاهرة" إلا إذا كانت فعلاً في القاهرة! إذا لم يُذكر أي مكان أو محافظة اترك governorate و suggested_governorate_slug بقيمة null.
5. اختر التصنيف الدقيق للوظيفة في "suggested_category_slug" من القائمة الحصرية التالية فقط:
- drivers (سائقين، رخصة أولى/ثانية/ثالثة/خاصة، كلارك، مندوب توصيل، تروسيكل، دليفري)
- accounting-finance (محاسبين، مالية، كاشير، مراجع)
- manual-labor (عمال إنتاج، تعبئة، تغليف، مخازن، نظافة، خدمات، أوفيس بوي)
- technicians-craftsmen (فنيين، كهربائي، ميكانيكي، لحام، براد، صيانة، تكييف، ألوميتال، نجار، سباك)
- security (أفراد أمن وحراسة، مشرف أمن)
- sales (مبيعات، سيلز، مناديب مبيعات، بائعين)
- customer-service (خدمة عملاء، كول سنتر)
- it-software (برمجة، مطورين، IT، شبكات)
- engineering (مهندسين بجميع التخصصات)
- medical-pharma (أطباء، صيادلة، تمريض، معامل وتحاليل)
- education-teaching (مدرسين، معلمين، حضانات)
- management-hr (موارد بشرية HR، إدارة، سكرتارية، مدير مكتب)
- marketing-advertising (تسويق، جرافيك، دعاية وإعلان)
- legal (محاماة وشؤون قانونية)
- hospitality-food (مطاعم، فنادق، شيف، ويتر، باريستا، هاوس كيبينج)

النص المرفق إن وجد:
"""
${rawText || ''}
"""

أرجع JSON صالح فقط بهذه المفاتيح:
{
  "title": "المسمى الوظيفي النظيف",
  "company_name": "اسم الشركة أو شركة معلنة",
  "description": "تفاصيل وشروط الوظيفة",
  "requirements": "المتطلبات والمؤهل",
  "governorate": "اسم المحافظة بالعربية أو null",
  "suggested_governorate_slug": "cairo|alexandria|giza|qalyubia|dakahlia|sharqia|gharbia|monufia|beheira|kafr-el-sheikh|damietta|port-said|ismailia|suez|faiyum|beni-suef|minya|assiut|sohag|qena|luxor|aswan|red-sea|new-valley|matrouh|north-sinai|south-sinai أو null",
  "city": "المدينة أو المنطقة أو null",
  "salary_min": null,
  "salary_max": null,
  "experience_years": null,
  "qualification": "none|diploma|institute|bachelors|masters|phd",
  "contact_phone": "رقم الهاتف المصري أو null",
  "contact_whatsapp": "رقم الواتساب أو null",
  "suggested_category_slug": "أحد التصنيفات المذكورة أعلاه"
}`;

        return new Promise((resolve, reject) => {
            try {
                const parts = [{ text: prompt }];
                if (imagePayload) {
                    parts.push({
                        inlineData: {
                            mimeType: imagePayload.mimeType,
                            data: imagePayload.base64
                        }
                    });
                }

                const postData = JSON.stringify({
                    contents: [{ parts }],
                    generationConfig: {
                        temperature: 0.1,
                        responseMimeType: 'application/json'
                    }
                });

                const req = https.request({
                    hostname: 'generativelanguage.googleapis.com',
                    path: `/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Content-Length': Buffer.byteLength(postData)
                    },
                    timeout: 18000
                }, (res) => {
                    let body = '';
                    res.on('data', chunk => body += chunk);
                    res.on('end', () => {
                        if (res.statusCode !== 200) {
                            return reject(new Error(`HTTP ${res.statusCode}: ${body.substring(0, 120)}`));
                        }

                        try {
                            const parsed = JSON.parse(body);
                            let jsonText = parsed.candidates[0].content.parts[0].text || '';
                            jsonText = jsonText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
                            const jobObj = JSON.parse(jsonText);
                            resolve(jobObj);
                        } catch (parseErr) {
                            reject(new Error('JSON parse failed: ' + parseErr.message));
                        }
                    });
                });

                req.on('error', (err) => reject(err));
                req.on('timeout', () => { req.destroy(); reject(new Error('API timeout')); });
                req.write(postData);
                req.end();
            } catch (err) {
                reject(err);
            }
        });
    }

    fallbackExtraction(rawText, imageUrl = null, meta = {}) {
        const text = (rawText || '').trim();

        const phoneMatch = text.match(/(?:(?:\+?20|0020)?\s?)(01[0125][0-9]{8})/);
        const contactPhone = phoneMatch ? phoneMatch[1] : null;

        let whatsappPhone = null;
        const waMatch = text.match(/(?:واتس|واتساب|whatsapp|wa\.me)[\s:/-]*((?:(?:\+?20|0020)?\s?)01[0125][0-9]{8})/i);
        if (waMatch) {
            whatsappPhone = waMatch[1].replace(/\D/g, '').slice(-11);
        } else if (contactPhone) {
            whatsappPhone = contactPhone;
        }

        const suggestedCategorySlug = this.detectCategoryFromText(text);
        const detectedLoc = this.detectGovernorateFromText(text);

        let title = '';
        const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 3);
        if (lines.length > 0) {
            title = lines[0]
                .replace(/^(مطلوب|عاجل|وظيفة|اعلان|إعلان|فرصة عمل)[\s:/-]*/i, '')
                .replace(/[💥🔥✨⚡️🚀📢🔴📣]/g, '')
                .trim();
            if (title.length > 70) title = title.substring(0, 70);
        }

        if (!title || title.length < 3) {
            title = 'وظيفة شاغرة جديدة';
        }

        return {
            title,
            company_name: 'شركة معلنة',
            description: text || 'تفاصيل وشروط الوظيفة موضحة بالصورة المرفقة. اضغط تقديم لرؤية التفاصيل وبيانات التواصل.',
            requirements: null,
            governorate: detectedLoc ? detectedLoc.governorate : 'القاهرة',
            suggested_governorate_slug: detectedLoc ? detectedLoc.suggested_governorate_slug : 'cairo',
            city: detectedLoc ? detectedLoc.city : null,
            salary_min: null,
            salary_max: null,
            experience_years: null,
            qualification: 'none',
            contact_phone: contactPhone,
            contact_whatsapp: whatsappPhone,
            confidence_score: 0.6,
            suggested_category_slug: suggestedCategorySlug
        };
    }
}

module.exports = new AiService();
