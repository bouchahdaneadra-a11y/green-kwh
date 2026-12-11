# Green kWh — شهادات الطاقة المتجددة (Fabric + Hedera)

نموذجان مستقلان لنفس حالة الاستخدام، يربط بينهما سكربت صغير خارج الشبكتين:

```
 Fabric test-network                                    Hedera testnet
 Org1 = المنتج الشمسي                                    HTS token GKWH (1 وحدة = 1 kWh)
 Org2 = جهة الإصدار + مشغل الشبكة                        الخزينة/supply/KYC = جهة الإصدار
 chaincode: Issue/List/Transfer/Retire/History           HCS topic = "مراسي" الهاشات
        │                                                       ▲
        └──────── link script: {fabricTxId, sha256(record)} ────┘
```

## 0) المتطلبات
- **Linux أو macOS أو Windows + WSL2** (Fabric لا يعمل مباشرة على Windows). نفّذ كل الأوامر داخل WSL.
- Docker (+ docker compose)، Git، curl، jq، **Node.js 18+**.
- حساب Hedera testnet من https://portal.hedera.com (اختر **ECDSA**) وانسخ *Account ID* و*DER encoded private key*.

## 1) التثبيت (مرة واحدة)
```bash
# أ) fabric-samples (Fabric 3.x) بجانب مجلد المشروع
curl -sSLO https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh
chmod +x install-fabric.sh
./install-fabric.sh docker samples binary

# ب) مكتبات المشروع
cd green-kwh
npm install

# ج) الإعدادات
cp .env.example .env
nano .env        # ضع OPERATOR_ID و OPERATOR_KEY و TEST_NETWORK_PATH (المسار الكامل إلى fabric-samples/test-network)
```

## 2) الجزء الأول — Fabric
```bash
bash scripts/fabric-up.sh           # يشغّل الشبكة وينشر chaincode (يستغرق 2-4 دقائق أول مرة)
bash scripts/fabric-demo.sh         # create / read / update / history
bash scripts/fabric-forbidden.sh    # الملاحظة المطلوبة: العمليات الممنوعة على Fabric
```
**ما يجب أن تراه:** نجاح `status:200` للعمليات الصحيحة، وأخطاء واضحة للممنوعة
(`only the owner ... can do this`, `is not a registered BUYER`, `only the issuing body (Org2MSP)`, `already RETIRED`).

## 3) الجزء الثاني — Hedera (بالترتيب)
```bash
npm run h:accounts     # ينشئ producer, buyer1, buyer2, outsider  (يحفظها في hedera-state.json)
npm run h:topic        # موضوع HCS للمراسي
npm run h:token        # توكن GKWH
npm run h:kyc          # association + منح KYC (لـ producer و buyer1 فقط)
npm run h:lifecycle    # mint 1000 → producer → بيع 600 لـ buyer1 → retire 250 (burn)
npm run h:balances     # الأرصدة من mirror node
npm run h:forbidden    # الملاحظة المطلوبة: العمليات الممنوعة على Hedera
```
كل أمر يطبع: txId، **consensus timestamp**، رابط **HashScan**، وزمن التنفيذ. احتفظ بها للتقرير ولقطات الشاشة.

## 4) الجزء الثالث — سكربت الربط (Fabric → HCS)
```bash
npm run link:demo      # دورة حياة كاملة على Fabric، كل معاملة تُثبَّت هاشها على HCS، ثم التحقق، ثم محاولة "double claim"
npm run check          # يعيد حساب الهاش من Fabric ويقارنه بما على HCS  → كل الأسطر ✔ MATCH
npm run check:tamper   # يغيّر رقماً واحداً في أول سجل → يظهر ✘ MISMATCH (يثبت أن أي تعديل ينكشف)
```
تنفيذ معاملة واحدة يدوياً مع التثبيت:
```bash
npm run link -- org2 Admin RegisterParticipant Admin@org1.example.com PRODUCER
npm run link -- org1 Admin ListCertificate CERT-001
```

## 5) ترتيب العرض (4 دقائق)
1. (30 ث) شرح الحالة: منتج، جهة إصدار، مشتري، لا احتساب مزدوج.
2. `bash scripts/fabric-demo.sh` (أو `npm run link:demo`) — جزء Fabric.
3. `npm run h:lifecycle` ثم فتح معاملة على HashScan — جزء Hedera.
4. `npm run check` ثم `npm run check:tamper` — الربط.
5. `npm run h:forbidden` + `bash scripts/fabric-forbidden.sh` — الملاحظة.

> **نصيحة:** نفّذ كل الخطوات قبل العرض مرة كاملة، وسجّل شاشة (screencast) كاحتياط إن تعطّل testnet.
> **كل عضو يجب أن يعرف تشغيل العرض** لأن من يشغّله يُسحب عشوائياً.

## 6) حل المشاكل الشائعة
| المشكلة | الحل |
|---|---|
| `network.sh: command not found` / مسار خطأ | تأكد أن `TEST_NETWORK_PATH` مسار كامل يشير إلى `fabric-samples/test-network` |
| `permission denied` على docker | `sudo usermod -aG docker $USER` ثم أعد فتح الطرفية |
| فشل `deployCC` بسبب npm | تحقق من الإنترنت داخل Docker، وأعد `./network.sh down` ثم `fabric-up.sh` |
| `ENOENT ... signcerts` | لا تستخدم `-ca` عند تشغيل الشبكة؛ السكربت يستخدم هويات cryptogen |
| `INSUFFICIENT_PAYER_BALANCE` | حسابك على testnet نفد رصيده؛ أنشئ حساباً جديداً من البوابة |
| `No anchors on the topic yet` | انتظر 5-10 ثوانٍ (تأخر mirror node) وأعد `npm run check` |
| عند تجربة الأرقام: `TOKEN_NOT_ASSOCIATED...` | شغّل `npm run h:kyc` قبل `h:lifecycle` |
| ترتيب خطأ في الأوامر | أعد من الصفر: `npm run h:accounts` ينشئ حسابات جديدة ويمسح الحالة (ثم topic, token, kyc) |

## 7) هيكل المشروع
```
fabric-chaincode/lib/greenkwh.js   chaincode (قواعد العمل + دورة الحياة + History)
scripts/                           تشغيل Fabric (up / demo / forbidden)
src/hedera/01..07                  سكربتات Hedera
src/link/                          سكربت الربط والتحقق (Fabric Gateway + HCS)
docs/REPORT_TEMPLATE.md            قالب التقرير (4-6 صفحات)
docs/CONCEPTS_AR.md                المفاهيم الثمانية مربوطة بمشروعكم (للأسئلة الفردية)
```
