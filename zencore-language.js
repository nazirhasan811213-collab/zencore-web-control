(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else api.mount(root);})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const rows=`
Analisis|Analysis
Rekod|Records
Akaun|Account
Akaun saya|My account
Navigasi utama|Main navigation
Baca setup. Ikut SOP. Jaga risiko.|Read the setup. Follow the SOP. Manage risk.
Kenali ZenCore ↗|Discover ZenCore ↗
Dashboard pasaran|Market dashboard
Harga semasa dan pelan trade untuk Gold dan Bitcoin.|Current prices and trade plans for Gold and Bitcoin.
Order manual MT5|Manual MT5 order
Menyemak sambungan MT5…|Checking MT5 connection…
Sahkan order MT5|Confirm MT5 order
BATAL|CANCEL
HANTAR ORDER|SUBMIT ORDER
Kawalan Auto Trade|Auto Trade controls
SEMAK STATUS|CHECK STATUS
Menunggu status sistem.|Waiting for system status.
ON SISTEM|SYSTEM ON
SAHKAN|CONFIRM
Snapshot posisi MT5|MT5 position snapshot
Menunggu snapshot MT5|Waiting for MT5 snapshot
ANALISIS PINE|PINE ANALYSIS
Pilih pair scanner|Select scanner pair
Signal Pine baharu|New Pine signal
Pilihan utama · XAUUSD dan BTCUSD|Top pick · XAUUSD and BTCUSD
Tunggu data Pine|Waiting for Pine data
Setup dan pelan trade|Setup and trade plan
TUNGGU DATA|WAITING FOR DATA
Menunggu data Pine|Waiting for Pine data
Pelan trade|Trade plan
Tindakan seterusnya|Next action
Tunggu data terkini|Waiting for latest data
Harga entry Pine|Pine entry price
Apa perlu tunggu atau semak|What to wait for or check
Sasaran pertama|First target
Ganjaran : Risiko|Reward : Risk
Semak sebelum trade|Check before trading
Semak trend dan momentum di Bukti Pine.|Check trend and momentum in Pine evidence.
Semak entry, SL dan TP1.|Check entry, SL and TP1.
Semak Bid/Ask, spread dan komisen di MT5. Nisbah sebelum kos.|Check bid/ask, spread and commission in MT5. Ratio before costs.
Hadkan risiko semua layer. Semak berita sebelum pilih lot.|Limit combined layer risk. Check news before choosing lot size.
Saiz posisi · CME|Position sizing · CME
Kalendar ekonomi · FRED|Economic calendar · FRED
Kemajuan setup|Setup progress
Lihat carta Pine ↓|View Pine chart ↓
Buka analisis penuh →|Open full analysis →
Kekuatan setup|Setup strength
SKOR TEKNIKAL|TECHNICAL SCORE
Perkara penting trader kena alert|Important trader alerts
Peta Harga 3D|3D Price Map
Harga Pine|Pine price
Tunggu data|Waiting for data
Paras pelan harga|Trade plan levels
Menunggu data TradingView.|Waiting for TradingView data.
Paparan scanner|Scanner view
Ringkasan|Summary
Pelan harga|Price plan
Bukti Pine|Pine evidence
Keadaan market dan entry|Market and entry conditions
Langkah seterusnya|Next step
Arah harga|Price direction
Keadaan pasaran|Market conditions
Kekuatan BUY|BUY strength
Kekuatan SELL|SELL strength
Pergerakan harga|Price movement
Jangkaan tiga candle|Three-candle outlook
Julat harga anggaran|Estimated price range
Halangan searah setup|Obstacle in setup direction
Bacaan sokongan Pine untuk timeframe ini.|Pine supporting readings for this timeframe.
Menunggu bacaan Pine untuk timeframe ini.|Waiting for Pine readings for this timeframe.
Ulasan dan bukti setup|Setup notes and evidence
Menunggu bacaan Pine.|Waiting for Pine readings.
Paras pelan Pine|Pine plan levels
Tiada paras entry, SL atau TP tersedia.|No entry, SL or TP levels available.
Carta Pine|Pine chart
Pair carta|Chart pair
Timeframe chart dashboard|Dashboard chart timeframe
Tetapan Auto Trade|Auto Trade settings
Konfigurasi Auto Trade|Auto Trade configuration
Lihat update market|View market updates
Update setup akan keluar bila data masuk.|Setup updates will appear when data arrives.
Status order & sambungan|Order and connection status
Status sambungan|Connection status
ANALISIS · SETIAP 2 MIN|ANALYSIS · EVERY 2 MIN
TENGAH CONNECT|CONNECTING
TENGAH CHECK|CHECKING
SAMBUNGAN MT5|MT5 CONNECTION
Ringkasan akaun MT5|MT5 account summary
AKAUN MT5|MT5 ACCOUNT
Menunggu pengesahan sambungan|Waiting for connection confirmation
Penafian risiko|Risk disclaimer
PENAFIAN RISIKO|RISK DISCLAIMER
ZenCore tidak menjamin keuntungan; dagangan berisiko tinggi dan boleh menyebabkan kehilangan sebahagian atau seluruh modal.|ZenCore does not guarantee profits; trading involves high risk and may result in loss of part or all of your capital.
Rekod signal ↗|Signal records ↗
Buka ZenCore Copilot untuk analisis Gold|Open ZenCore Copilot for Gold analysis
Gold sekarang macam mana? ↗|What is Gold doing now? ↗
Gold sekarang macam mana?|What is Gold doing now?
Jom check arah Gold, setup dan apa yang patut buat sekarang.|Review Gold direction, setups and what to watch next.
Tutup analisis|Close analysis
Strategi untuk analisis Copilot|Copilot analysis strategy
Bacaan ikut data latest. Market boleh berubah — tak ada jaminan tepat atau profit.|Readings use the latest data. Markets can change; accuracy and profits are not guaranteed.
TF1 dan TF3 Scalping|TF1 and TF3 scalping
Paparan timeframe|Timeframe view
Semua TF|All timeframes
Tengah connect data…|Connecting to data…
Analisis TF1 dan TF3|TF1 and TF3 analysis
Chart ZenCore ikut candle dan indikator daripada feed Pine TF masing-masing. Sejarah dikumpul sejak server bermula; data yang belum diterima tidak direka. Chart TradingView tersedia sebagai rujukan harga.|ZenCore charts use candles and indicators from the corresponding Pine timeframe. History is collected from server startup; missing data is not fabricated. TradingView charts are available for price reference.
Status Auto Trade MT5|MT5 Auto Trade status
Entry baharu disekat.|New entries are blocked.
BELUM TERSAMBUNG|NOT CONNECTED
POSISI PAIR SEMASA|CURRENT PAIR POSITIONS
BUKA AUTO TRADE →|OPEN AUTO TRADE →
Tiada posisi MT5 untuk pair ini.|No MT5 positions for this pair.
sekat entry baharu; posisi terbuka terus diurus oleh EXIT 32.3 StepLock. Emergency Close All hanya tersedia dalam Auto Trade Control Center.|Blocks new entries; open positions remain managed by EXIT 32.3 StepLock. Emergency Close All is available only in Auto Trade Control Center.
Tengah load akaun…|Loading account…
MEMUATKAN|LOADING
Keputusan signal, jelas tanpa teka-teki.|Clear signal results without guesswork.
Semak entry, sasaran dicapai dan signal exit untuk XAUUSD dan BTCUSD.|Review entries, targets reached and exit signals for XAUUSD and BTCUSD.
STATUS DATA|DATA STATUS
VALIDATION SAHAJA|VALIDATION ONLY
Bukan trade broker atau rekod P/L MT5|Not broker trades or MT5 P/L records
Penerangan data result|About results data
Ini prestasi signal ZenCore, bukan keuntungan akaun.|This is ZenCore signal performance, not account profit.
Rekod bermula 1 November 2026 (MYT). Simpanan 2 bulan bergulir berdasarkan tarikh entry; rekod lebih lama dipadam automatik.|Records start on 1 November 2026 (MYT). Rolling two-month retention is based on entry date; older records are deleted automatically.
Entry, TP dan close signal TF1/TF15 disimpan dalam database dan kekal selepas restart. Kadar TP menggunakan jumlah signal tersimpan. Kadar SL hanya dipaparkan jika bukti setiap setup lengkap; — bermaksud belum cukup bukti. TP dicapai bukan bukti untung; hasil untung/rugi close tidak diandaikan.|TF1/TF15 entry, TP and close signals are stored persistently. TP rates use stored signal counts. SL rates are shown only with complete evidence; — means insufficient evidence. Reaching TP does not prove profit; closing P/L is not assumed.
Ringkasan keputusan signal|Signal results summary
JUMLAH SAMPLE|TOTAL SAMPLE
Signal entry direkod|Recorded entry signals
Termasuk setup diganti|Includes replaced setups
TP1 DICAPAI|TP1 REACHED
Harga mencapai TP1|Price reached TP1
SIGNAL TAMAT|SIGNAL ENDED
Close atau setup diganti|Closed or replaced setup
KADAR TP1|TP1 RATE
KADAR TP2|TP2 RATE
KADAR TP3|TP3 RATE
KADAR SL|SL RATE
Bukti SL belum tersedia|SL evidence unavailable
BELUM ADA CLOSE|NO CLOSE YET
Belum ada signal close direkod|No close signals recorded
Rekod mengikut pair|Records by pair
TP1 / TAMAT|TP1 / ENDED
Memuatkan scoreboard...|Loading scoreboard...
Signal masih open|Open signals
Belum ada signal open.|No open signals yet.
Bila setup aktif, rekod signal akan keluar kat sini.|Active setups will appear here.
Kawalan result|Results controls
Filter outcome|Filter outcome
SEMUA|ALL
SEMUA PAIR|ALL PAIRS
ARAH|DIRECTION
Semua keputusan terkini|All latest results
Belum diupdate|Not updated yet
MASA|TIME
TP DICAPAI|TP REACHED
Memuatkan signal history...|Loading signal history...
Arkib keputusan signal kekal|Persistent signal results archive
Arkib validation lama|Historical validation archive
Ini rekod signal selesai yang dah disimpan, bukan profit/loss broker. Rekod lama atau signal yang tak diterima masa sistem down tak boleh direka semula.|These are stored completed signal records, not broker profit/loss. Missing records from downtime cannot be reconstructed.
HASIL|RESULT
SKOR SOP|SOP SCORE
Memuatkan arkib…|Loading archive…
Keputusan validation bukan jaminan prestasi masa depan.|Validation results do not guarantee future performance.
Kawal Auto Trade MT5.|Manage MT5 Auto Trade.
Pilih TF1 atau TF3, tetapkan lot dan layer, kemudian semak sambungan MT5.|Choose TF1 or TF3, set lot size and layers, then check the MT5 connection.
REAL melalui EA/Connector Windows terbaru|REAL through the latest Windows EA/Connector
Perlindungan credential|Credential protection
Credential MT5 dienkripsi dalam browser sebelum dihantar.|MT5 credentials are encrypted in the browser before submission.
Password broker kekal dalam MT5. Nombor akaun dipaparkan separa sahaja.|Broker passwords remain in MT5. Account numbers are partially masked.
PASSWORD DILINDUNGI|PASSWORD PROTECTED
Fasa 1: EA + Connector pada PC Windows.|Phase 1: EA + Connector on Windows PC.
Buka ZenCore Connector → klik Pasang EA → login ZenCore → link akaun MT5 pilihan anda. Tak perlu set WebRequest atau API Python. Password broker kekal dalam MT5.|Open ZenCore Connector → install EA → sign in to ZenCore → link your chosen MT5 account. No WebRequest or Python API needed. Broker passwords stay in MT5.
Stop worker lama sebelum tukar. Bila akaun dah link, pair, lot, layer dan ON/OFF semua set kat sini.|Stop the old worker before switching. Once linked, configure pairs, lot size, layers and ON/OFF here.
Auto Trade ialah pilihan trader|Auto Trade is optional
Nak guna Auto Trade? Sambung MT5 dulu.|Want to use Auto Trade? Connect MT5 first.
Bila pilih Auto Trade, akaun MT5, cadangan lot/layer dan butang ON/STOP akan keluar.|Choose Auto Trade to see the MT5 account, lot/layer suggestions and ON/STOP controls.
MULA AUTO TRADE|START AUTO TRADE
Ringkasan Auto Trade|Auto Trade summary
Entry baharu disekat|New entries blocked
BELUM CONNECT|NOT CONNECTED
Tiada heartbeat|No heartbeat
Daripada snapshot MT5|From MT5 snapshot
Belum dikonfigurasi|Not configured
Sambungan akaun MT5|MT5 account connection
Belum dipautkan|Not linked
BELUM LINK|NOT LINKED
MT5 belum connect. Buka Connector kat PC Windows untuk link akaun.|MT5 is not connected. Open Connector on Windows to link your account.
Sambung dalam ZenCore|Connect in ZenCore
Isi login, password dan server dalam popup. Browser encrypt dulu sebelum hantar.|Enter your login, password and server in the popup. The browser encrypts them before submission.
SAMBUNG MT5|CONNECT MT5
Nak tukar akaun MT5?|Switch MT5 account?
Reset kosongkan semua setting dan putus link lama. Posisi broker perlu ditutup sendiri di MT5.|Reset clears settings and disconnects the old link. Broker positions must be closed manually in MT5.
RESET LINK AKAUN MT5|RESET MT5 ACCOUNT LINK
Legacy Secure Pod (rollback sahaja)|Legacy Secure Pod (rollback only)
Aliran PC/Azure lama dikekalkan sementara sebagai rollback dan tidak digunakan oleh reka bentuk hosted baharu.|The old PC/Azure workflow is retained for rollback only and is not used by the new hosted design.
JANA KOD LEGACY|GENERATE LEGACY CODE
KAWALAN SISTEM|SYSTEM CONTROLS
Tiada entry baharu akan dihantar.|No new entries will be sent.
STOP ENTRY hanya menghentikan entry baharu.|STOP ENTRY only stops new entries.
Entry baru terus stop. Posisi yang dah buka tetap diurus ikut EXIT 32.3 StepLock.|New entries stop immediately. Open positions remain managed by EXIT 32.3 StepLock.
Strategi MT5|MT5 strategy
SEMAK RISIKO|CHECK RISK
Modal, layer dan saiz lot|Capital, layers and lot size
MODAL (USD)|CAPITAL (USD)
Saiz posisi scalping|Scalping position size
TIADA ENTRY|NO ENTRY
Isi lot|Enter lot size
Bilangan layer|Number of layers
Isi layer|Enter layers
Jumlah lot|Total lot
Isi lot dan layer untuk aktifkan entry bagi pair dan timeframe tersebut.|Enter lot size and layers to enable entries for that pair and timeframe.
Pair dan waktu Auto Trade|Auto Trade pairs and trading hours
Strategi Auto Trade|Auto Trade strategy
Pilih strategi|Choose strategy
TF1 · Scalping 1 minit|TF1 · 1-minute scalping
TF3 · Scalping 3 minit|TF3 · 3-minute scalping
Pair Auto Trade|Auto Trade pair
XAUUSD sahaja|XAUUSD only
BTCUSD sahaja|BTCUSD only
Waktu news|News hours
Trade waktu news|Trade during news
Skip waktu news|Skip news hours
Jika skip, entry berehat pada 2:00–2:30 pagi, 8:30–9:00 malam dan 9:30–10:30 malam MYT.|If skipped, entries pause at 2:00–2:30 AM, 8:30–9:00 PM and 9:30–10:30 PM MYT.
Jadual dagangan Malaysia|Malaysia trading schedule
Guna jadual dagangan (MYT)|Use trading schedule (MYT)
Awal pagi|Early morning
Pagi|Morning
Petang|Afternoon
Malam|Evening
2:00–4:00 pagi|2:00–4:00 AM
8:30–11:30 pagi|8:30–11:30 AM
2:30–5:00 petang|2:30–5:00 PM
8:30–11:00 malam|8:30–11:00 PM
Entry Manual · Auto Exit|Manual Entry · Auto Exit
Auto Exit posisi manual|Manual position Auto Exit
BELUM DISAHKAN EA|NOT CONFIRMED BY EA
Urus exit untuk posisi manual baharu|Manage exits for new manual positions
Pair Auto Exit|Auto Exit pair
EA 2.35 mengira BTCUSD daripada ATR(8) M2 candle terakhir yang tutup ketika entry. SL = 1× ATR, TP1 = 1×, TP2 = 2× dan TP3 = 3×. Isian di bawah ialah jarak harga XAUUSD.|EA 2.35 calculates BTCUSD from ATR(8) of the last closed M2 candle at entry. SL = 1× ATR, TP1 = 1×, TP2 = 2× and TP3 = 3×. The fields below are XAUUSD price distances.
Tick/untick dihantar terus kepada EA. OFF menghentikan pengurusan EA selepas disahkan; SL/TP yang sudah dipasang pada broker kekal. Posisi auto trade mempunyai kawalan berasingan.|Checkbox changes are sent directly to the EA. OFF stops EA management after confirmation; broker SL/TP already set remain. Auto Trade positions have separate controls.
SL dan TP XAUUSD|XAUUSD SL and TP
Jarak harga daripada entry. BTCUSD ikut ATR.|Price distance from entry. BTCUSD uses ATR.
SIMPAN TP/SL MANUAL|SAVE MANUAL TP/SL
Khusus entry manual:|Manual entries only:
TP1/TP2/TP3 ialah paras untuk menggerakkan SL, bukan arahan tutup posisi. EA mengosongkan TP broker pada posisi yang diambil alih.|TP1/TP2/TP3 are levels for moving SL, not position-close instructions. The EA clears broker TP for positions it manages.
Entry dibuka: SL dikira daripada harga fill MT5.|Entry opened: SL is calculated from the MT5 fill price.
Harga sampai TP1: SL ke harga entry.|Price reaches TP1: SL moves to entry.
Harga sampai TP2: SL ke TP1.|Price reaches TP2: SL moves to TP1.
Harga sampai TP3: SL ke TP2.|Price reaches TP3: SL moves to TP2.
Harga melepasi TP3 sebanyak 2.00 untuk XAUUSD atau 1× ATR untuk BTCUSD pada EA 2.35: SL ke TP3.|Price exceeds TP3 by 2.00 for XAUUSD or 1× ATR for BTCUSD on EA 2.35: SL moves to TP3.
BUY: paras sasaran di atas entry. SELL: paras sasaran di bawah entry. SL hanya bergerak ke arah mengunci untung. Posisi ditutup apabila SL aktif disentuh. Signal exit Pine tidak menutup posisi dalam mod ini. Gunakan EA 2.44 / Connector 2.1.44 atau VPS Manager 1.1.28 untuk TF1 baharu.|BUY targets are above entry; SELL targets are below entry. SL moves only to lock profit. Positions close when active SL is touched. Pine exit signals do not close positions in this mode. Use EA 2.44 / Connector 2.1.44 or VPS Manager 1.1.28 for the newer TF1.
Untuk XAUUSD, anda boleh ubah jarak TP/SL. Medan kosong guna default: TP1 2.00, TP2 4.00, TP3 6.00, SL 3.00. TP1 mesti kurang daripada TP2 dan TP2 kurang daripada TP3. Tetapan baharu digunakan untuk posisi manual baharu; pelan posisi yang sudah diambil alih dikekalkan.  Hanya akaun hedging; posisi lama dan EA lain tidak diambil alih. TP/SL dikira dari entry setiap tiket. Had 10 layer ialah amaran sahaja; posisi tambahan tetap dilindungi. Saiz lot ikut entry anda. Tetapan berkuat kuasa selepas EA menerima arahan Simpan. SL sedia ada yang lebih ketat dikekalkan.|For XAUUSD you can change TP/SL distances. Blank fields use defaults: TP1 2.00, TP2 4.00, TP3 6.00, SL 3.00. TP1 must be below TP2, and TP2 below TP3. New settings apply to new manual positions; existing managed plans stay unchanged. Hedging accounts only; older positions and positions from other EAs are not taken over. TP/SL is calculated from each ticket's entry. The 10-layer limit is a warning only; additional positions remain protected. Lot size follows your entry. Settings take effect after the EA receives Save. A tighter existing SL is retained.
Saya faham lot dan layer besar boleh naikkan risiko. ZenCore akan bagi warning, tapi order tak dihalang selepas saya confirm.|I understand larger lots and layers increase risk. ZenCore warns me but does not block orders after I confirm.
Saya faham risiko saiz lot dan layer.|I understand the risk of lot size and layers.
SIMPAN KONFIGURASI|SAVE CONFIGURATION
Anggaran setup semasa|Current setup estimate
PAIR RUJUKAN|REFERENCE PAIR
ANGGARAN RISIKO|ESTIMATED RISK
Menunggu active plan|Waiting for active plan
Tunggu level entry, SL dan info broker dulu untuk kira risiko sebenar.|Wait for entry, SL and broker details to calculate actual risk.
CADANGAN ZENCORE|ZENCORE SUGGESTION
Cadangan lot/layer perlukan setup aktif dan info saiz lot broker.|Lot/layer suggestions require an active setup and broker volume specifications.
GUNA CADANGAN|USE SUGGESTION
Tiada hard block kerana risk level.|No hard block based on risk level.
Security, invalid command atau Secure Pod offline tetap boleh menghalang execution.|Security, invalid commands or an offline Secure Pod may still block execution.
Posisi sedang diurus|Managed positions
Belum ada posisi MT5 aktif.|No active MT5 positions yet.
Aktiviti Auto Trade|Auto Trade activity
BELUM UPDATE|NOT UPDATED
Butiran teknikal dan sebab penolakan entry|Technical details and entry rejection reasons
Diagnostik execution|Execution diagnostics
Belum ada aktiviti Auto Trade.|No Auto Trade activity yet.
Tutup|Close
Hidupkan keseluruhan sistem?|Activate the entire system?
Selepas Secure Pod mengakui arahan ini, setup Normal SOP yang READY boleh dihantar terus ke MT5.|After the Secure Pod acknowledges this command, READY Normal SOP setups may be sent directly to MT5.
TAIP AKTIFKAN DEMO|TYPE AKTIFKAN DEMO
Sambungkan akaun MT5 Demo|Connect MT5 Demo account
Memuatkan public encryption key…|Loading public encryption key…
PASSWORD AKAUN ZENCORE|ZENCORE ACCOUNT PASSWORD
TAIP CONNECT MT5 DEMO|TYPE CONNECT MT5 DEMO
Sebelum submit:|Before submitting:
Login, password dan server dienkripsi menggunakan RSA-OAEP + AES-256-GCM. ZenCore web hanya menerima ciphertext.|Login, password and server are encrypted using RSA-OAEP + AES-256-GCM. ZenCore web receives only ciphertext.
ENKRIP & SAMBUNG|ENCRYPT & CONNECT
Pautkan Secure Pod|Pair Secure Pod
Kod sekali guna ini memasangkan worker pada Windows milik trader. Ia bukan ID atau password MT5.|This one-time code pairs the worker on the trader's Windows system. It is not an MT5 ID or password.
PC WINDOWS SENDIRI|OWN WINDOWS PC
Untuk sambungan Demo sekarang. PC dan MT5 kena sentiasa hidup.|For the current Demo connection. PC and MT5 must remain running.
Untuk host Windows terasing milik trader.|For a trader-owned isolated Windows host.
TAIP PAIR SECURE POD|TYPE PAIR SECURE POD
KOD PAIRING SEKALI GUNA|ONE-TIME PAIRING CODE
SALIN KOD|COPY CODE
TUTUP|CLOSE
JANA KOD|GENERATE CODE
Tutup semua posisi MT5?|Close all MT5 positions?
Butang ni akan cuba close semua posisi dan stop entry baru. Order close masih perlukan connection broker.|This attempts to close all positions and stop new entries. Closing orders still requires a broker connection.
TAIP TUTUP SEMUA|TYPE TUTUP SEMUA
Update profil dan keselamatan akaun kat sini. Urusan tukar IB masih melalui Admin.|Update profile and account security here. IB changes must go through an administrator.
Tempoh aktif 14 hari|14-day active period
Nama penuh|Full name
No. telefon|Phone number
Nombor telefon|Phone number
E-mel|Email
Password sekarang|Current password
Wajib jika ubah e-mel|Required when changing email
🔒 Client tak boleh tukar IB sendiri. Nak tukar e-mel? Confirm dengan password sekarang.|🔒 Clients cannot change their own IB. Confirm email changes with your current password.
Tukar Password|Change password
Password baru minimum 10 aksara, dengan sekurang-kurangnya satu huruf dan satu nombor.|New password must have at least 10 characters, including one letter and one number.
Password baru|New password
Ulang password baharu|Repeat new password
Pengenalan ZenCore|About ZenCore
Analysis dahulu. Entry bila cukup syarat.|Analysis first. Enter only when conditions are met.
Semua yang trader perlu, dalam satu tempat.|Everything traders need, in one place.
Check Gold TF1 dan TF15, tengok SOP entry dan manage posisi ikut EXIT 32.3 StepLock — semua dalam ZenCore.|Review Gold TF1 and TF15, check entry SOP and manage positions using EXIT 32.3 StepLock — all in ZenCore.
Ciri utama|Key features
ZenCore bantu baca market dan manage proses trade. Tak ada jaminan profit. Jaga risiko dan guna akaun demo masa test.|ZenCore helps you read markets and manage trading. Profits are not guaranteed. Manage risk and use a demo account for testing.
Selamat kembali|Welcome back
Login ZenCore untuk buka dashboard dan Analysis.|Sign in to ZenCore to open Dashboard and Analysis.
ID ZenCore / E-mel|ZenCore ID / Email
ZCuser 1 atau nama@email.com|ZCuser 1 or name@email.com
Masukkan password|Enter password
Tunjukkan password|Show password
LIHAT|SHOW
MASUK KE ZENCORE|SIGN IN TO ZENCORE
Nak daftar akaun baru? Guna link rasmi dari Admin atau IB.|Need an account? Use an official link from your administrator or IB.
Daftar Client — ZenCore Precision Entry|Client Registration — ZenCore Precision Entry
Pendaftaran client ZenCore|ZenCore client registration
Satu akaun. Satu IB. Rekod kekal.|One account. One IB. Persistent records.
Client ikut IB pada link yang digunakan untuk daftar. Lepas daftar, client tak boleh tukar IB sendiri.|Clients are assigned to the IB in their registration link. They cannot change their own IB after registering.
Ciri pendaftaran|Registration features
Daftar guna link rasmi Admin atau IB yang masih aktif. Link tanpa kod IB sah tak boleh digunakan.|Register using an active official administrator or IB link. Links without a valid IB code cannot be used.
Client baharu|New client
Daftar ZenCore|Register for ZenCore
Isi maklumat client. Pendaftaran mesti diluluskan Admin sebelum boleh log masuk. IB ikut link daftar.|Enter client information. Registration must be approved by an administrator before sign-in. The IB follows your registration link.
DAFTAR DI BAWAH IB|REGISTER UNDER IB
Mengesahkan link IB...|Verifying IB link...
Sila tunggu sebentar.|Please wait.
Masukkan nama penuh|Enter full name
Contoh: 0123456789|Example: 0123456789
Minimum 10 aksara|At least 10 characters
Ulang password|Repeat password
Masukkan semula password|Re-enter password
Saya confirm maklumat ni betul dan faham ZenCore bantu analysis, bukan jamin profit.|I confirm this information is correct and understand ZenCore supports analysis, not guaranteed profit.
DAFTAR CLIENT|REGISTER CLIENT
Sudah mempunyai akaun?|Already have an account?
ZENCORE • SERAHAN AKAUN|ZENCORE • ACCOUNT HANDOVER
Memuatkan akaun...|Loading account...
Password baharu|New password
Minimum 10 aksara, termasuk huruf dan nombor.|At least 10 characters, including letters and numbers.
Sahkan password baharu|Confirm new password
Lengkapkan & aktifkan akaun|Complete and activate account
Log keluar|Sign out
Tempoh aktif 14 hari bermula selepas profil lengkap. Tetapan trading telah disediakan oleh admin; akaun hanya boleh digunakan selepas langkah ini selesai.|The 14-day active period begins once your profile is complete. Trading settings have been prepared by the administrator; your account is usable only after this step.
Signal Aktif|Active signals
History Signal|Signal history
Rekod Pair|Pair records
Paparan rekod|Records view
Tiada signal pilihan sekarang|No preferred signal right now
Tunggu setup yang lulus SOP, disokong indikator dan mempunyai ruang ke TP1.|Wait for a setup that passes SOP, is supported by indicators and has room to TP1.
PAPAR BACAAN TERAKHIR|SHOWING LAST READINGS
SNAPSHOT PINE|PINE SNAPSHOT
HARGA TERAKHIR|LAST PRICE
DATA TERAKHIR|LAST DATA
DATA LAMA|OLD DATA
CANDLE LIVE|LIVE CANDLE
Data Pine belum segar.|Pine data is not fresh.
Tunggu data Pine terkini.|Wait for current Pine data.
— bermaksud Pine belum hantar bacaan itu.|— means Pine has not provided this reading.
Bacaan Pine terakhir · tunggu kemas kini.|Last Pine reading · awaiting update.
Harga bergerak sehala|Trending market
Arah sedang terbentuk|Direction forming
Harga berulang-alik|Choppy market
Harga masih bergerak dalam julat.|Price is still ranging.
HEMA dan WaveTrend belum menyokong arah skor yang sama.|HEMA and WaveTrend do not yet support the same direction.
Perbezaan skor masih kecil atau sokongan arah belum cukup kuat.|The score difference is small or directional support is not strong enough.
Skor, HEMA dan WaveTrend menyokong arah yang sama.|Score, HEMA and WaveTrend support the same direction.
Cenderung naik · BUY|Bullish bias · BUY
Cenderung turun · SELL|Bearish bias · SELL
Belum jelas|Unclear
Menunggu bacaan Pine yang lengkap.|Waiting for complete Pine readings.
Harga sudah melepasi paras pembatalan pelan. Tunggu setup baharu.|Price has passed the plan invalidation level. Wait for a new setup.
Harga sudah melepasi julat anggaran. Semak pelan dan status posisi semasa.|Price has exceeded the estimated range. Check the plan and current positions.
Julat belum tersedia untuk pelan ini. Semak paras Pine dan struktur semasa.|Range is unavailable for this plan. Check Pine levels and current structure.
Paras entry pelan|Planned entry level
Paras entry terakhir|Last entry level
Skor teknikal terakhir|Last technical score
Skor sokongan teknikal|Technical support score
Skor sokongan teknikal, bukan kebarangkalian profit.|Technical support score, not a profit probability.
Skor teknikal belum tersedia.|Technical score unavailable.
Bacaan terakhir · belum sah untuk entry baharu.|Last reading · not valid for a new entry.
Belum ada bacaan setup|No setup reading yet
Tunggu Pine hantar bacaan pertama.|Wait for the first Pine reading.
Tiada data untuk menilai setup.|No data to assess the setup.
Kekuatan market|Market strength
Harga sudah lepas SL pelan.|Price has passed the planned SL.
Harga sudah sampai TP1; jangan kejar.|Price has reached TP1; do not chase.
Market berulang-alik; risiko libas.|Choppy market; whipsaw risk.
Signal lama sudah tamat.|The previous signal has ended.
SOLID/SOP belum sahkan entry.|SOLID/SOP has not confirmed entry.
Semak jarak harga ke TP1 dan SL.|Check price distance to TP1 and SL.
Menunggu bacaan Pine|Waiting for Pine readings
Tiada entry aktif|No active entry
Signal lama dah tamat.|The previous signal has ended.
Tunggu SOLID baharu pada timeframe ini.|Wait for a new SOLID on this timeframe.
Tunggu SOLID baharu|Wait for a new SOLID
Belum ada setup aktif pada timeframe ini.|No active setup on this timeframe.
Semak semula bila SOLID BUY atau SELL muncul.|Check again when a SOLID BUY or SELL appears.
Elak entry baharu. Semak posisi di MT5 jika dah masuk.|Avoid new entries. Check MT5 positions if already entered.
Semak semula selepas candle tutup.|Check again after candle close.
Semak semula bila bacaan dah searah dan SOP lulus.|Check again when readings align and SOP passes.
Semak semula bila penilaian risiko tersedia.|Check again when the risk assessment is available.
Tunggu signal baharu.|Wait for a new signal.
Tiada setup SOLID aktif.|No active SOLID setup.
Paras entry, TP1 dan SL belum lengkap.|Entry, TP1 and SL levels are incomplete.
Harga sudah di paras SL atau melepasi paras itu.|Price has reached or passed SL.
Harga sudah di TP1 atau melepasi sasaran pertama.|Price has reached or passed TP1.
Sekatan libas Pine aktif.|Pine whipsaw filter is active.
Pine belum mengesahkan entry.|Pine has not confirmed entry.
Tunggu bacaan Pine dan semakan risiko yang lengkap.|Wait for complete Pine readings and risk checks.
Bacaan teknikal atau ruang pergerakan ke TP1 belum cukup kuat.|Technical support or room to TP1 is insufficient.
SOLID dan SOP lulus. Bacaan trend, momentum, struktur dan ruang harga menyokong laluan ke TP1.|SOLID and SOP pass. Trend, momentum, structure and price room support the path to TP1.
Data TF1 & TF3 masuk terus • connection aktif|TF1 & TF3 data streaming • connected
Tengah connect balik • masih check data sementara|Reconnecting • checking data meanwhile
Data TF1 & TF3 • check berkala sementara|TF1 & TF3 data • temporary polling
Feed terputus. Tengah cuba connect balik…|Feed disconnected. Reconnecting…
Ini data terakhir sahaja. Signal tak aktif sampai data fresh masuk.|Last data only. Signals are inactive until fresh data arrives.
Panduan ZenCore · 30 minit seterusnya|ZenCore guide · next 30 minutes
Panduan ZenCore · 1 jam seterusnya|ZenCore guide · next hour
BIAS PINE|PINE BIAS
SOP HIJAU|SOP PASSED
SOLID CHART TERAKHIR|LAST CHART SOLID
AKTIF|ACTIVE
BELUM|NOT YET
STATUS SETUP|SETUP STATUS
BELUM LENGKAP|INCOMPLETE
STATUS ORDER|ORDER STATUS
SEMAK AKTIVITI AUTO TRADE|CHECK AUTO TRADE ACTIVITY
KELENGKAPAN SOP|SOP COMPLETION
HEMA40 WAJIB|HEMA40 REQUIRED
LULUS|PASS
BATAL|CANCEL
Harga vs HEMA|Price vs HEMA
Arah HEMA|HEMA direction
80% ialah kelengkapan SOP, bukan win rate. Tiada tunggu candle berikutnya.|80% is SOP completion, not win rate. No waiting for the next candle.
SKOR ENTRY PINE|PINE ENTRY SCORE
Mendatar|Ranging
Lulus|Pass
Tunggu|Wait
TERPUTUS|DISCONNECTED
TUNGGU|WAIT
MONITOR DULU|MONITOR FIRST
DI ATAS|ABOVE
DI BAWAH|BELOW
DALAM CANDLE|INTRABAR
CANDLE DAH CLOSE|CANDLE CLOSED
Jangan masuk dahulu|Do not enter yet
Tunggu data baharu.|Wait for new data.
Data belum segar|Data is not fresh
Tunggu harga lengkap|Wait for complete prices
Pelan harga belum lengkap.|Price plan incomplete.
Tunggu entry, SL dan TP1.|Wait for entry, SL and TP1.
Tunggu setup baharu|Wait for a new setup
Paras batal disentuh.|Invalidation level touched.
TP1 sudah dicapai.|TP1 reached.
Semak posisi di MT5.|Check positions in MT5.
Semak sambungan MT5|Check MT5 connection
MT5 belum bersambung.|MT5 is not connected.
Semak Connector.|Check Connector.
Auto Trade aktif.|Auto Trade is active.
Elakkan buka order manual yang sama.|Avoid opening the same order manually.
Semak status Auto Trade|Check Auto Trade status
Semak posisi di MT5 dahulu.|Check MT5 positions first.
Auto Trade tidak aktif.|Auto Trade is inactive.
Tunggu signal SOLID|Wait for SOLID signal
Tiada SOLID BUY atau SELL.|No SOLID BUY or SELL.
Semak semula bila signal muncul.|Check again when a signal appears.
Tunggu pengesahan entry|Wait for entry confirmation
Tunggu harga entry.|Wait for entry price.
Harga tidak stabil. Tunggu.|Price is unstable. Wait.
Arah M1 bercanggah. Semak carta.|M1 direction conflicts. Check the chart.
Elak entry lewat. Semak baki ke TP1.|Avoid late entry. Check remaining distance to TP1.
Tunggu harga Pine terkini.|Wait for current Pine price.
Tunggu 2 candle tutup.|Wait for two candles to close.
Tunggu data Pine baharu.|Wait for new Pine data.
Arah pasaran dan unjuran tiga candle melawan setup.|Market direction and the three-candle outlook oppose the setup.
Unjuran tiga candle melawan setup.|The three-candle outlook opposes the setup.
Arah pasaran melawan setup.|Market direction opposes the setup.
Arah belum jelas · bacaan terakhir|Direction unclear · last reading
Semak arah HEMA dan WaveTrend pada carta. Tunggu SOLID dan SOP lulus pada timeframe ini.|Check HEMA and WaveTrend on the chart. Wait for SOLID and SOP confirmation on this timeframe.
Buka Carta Pine dan semak masa candle terakhir. Tunggu SOLID dan semakan SOP pada timeframe ini.|Open the Pine chart and check the last candle time. Wait for SOLID and SOP confirmation on this timeframe.
Bacaan setup belum lengkap.|Setup readings are incomplete.
Harga vs Basis|Price vs basis
Trend HEMA|HEMA trend
Harga lepas SOLID|Price passed SOLID
Signal carta|Chart signal
Arahan exit Pine|Pine exit command
Sebab exit Pine|Pine exit reason
Semak Bukti Pine.|Check Pine evidence.
Semak semula paras pelan dengan signal Pine baharu sebelum guna.|Recheck plan levels against a new Pine signal before use.
Paras entry, SL dan TP1 belum tersedia.|Entry, SL and TP1 levels are unavailable.
Akaun ZenCore|ZenCore account
Akaun tidak tersedia|Account unavailable
Tempoh belum bermula|Active period has not started
KEMAS KINI MT5|UPDATE MT5
JANA SEMULA|REGENERATE
JANA KOD PAIRING|GENERATE PAIRING CODE
Admin menghentikan entry Auto Trade untuk semua pengguna.|The administrator has stopped Auto Trade entries for all users.
Rehat news — entry baharu disekat; posisi terus diurus.|News pause — new entries blocked; existing positions remain managed.
Di luar waktu aktif trader Malaysia; posisi terus diurus.|Outside Malaysia trading hours; positions remain managed.
SEMAK INPUT|CHECK INPUT
ENTRY AKTIF|ENTRY ACTIVE
Diagnostik belum tersedia. Status MT5 dan kawalan Auto Trade dikekalkan.|Diagnostics unavailable. MT5 status and Auto Trade controls remain.
Tunggu setup aktif|Wait for an active setup
SOROK|HIDE
Link pendaftaran tidak sah|Invalid registration link
Minta link pendaftaran baharu daripada Admin atau IB anda.|Request a new registration link from your administrator or IB.
Aktifkan Akaun|Activate account
Belum ada data|No data yet
Menunggu setup|Waiting for a setup
Menunggu data Pine segar.|Waiting for fresh Pine data.
Tunggu pengesahan setup Pine.|Wait for Pine setup confirmation.
`;
 const norm=s=>s.replace(/\s+/g,' ').trim();
 const exact=new Map(rows.trim().split('\n').map(row=>{const i=row.indexOf('|');return [norm(row.slice(0,i)),row.slice(i+1)];}));
 // Only presentation. Keep order-side values and confirmation tokens untouched.
 const patterns=[
 [/^Aktifkan Akaun \| ZenCore$/,'Activate account | ZenCore'],
 [/^Belum ada bacaan untuk TF(\d+)\.$/,'No reading for TF$1 yet.'],
 [/^Semak order (BUY|SELL) di MT5$/,'Check $1 order in MT5'],
 [/^Semak pelan (BUY|SELL)$/,'Review $1 plan'],
 [/^Signal (BUY|SELL) belum disahkan\.$/,'$1 signal not confirmed.'],
 [/^Setup (BUY|SELL) dikesan\.$/,'$1 setup detected.'],
 [/^Tamat: /,'Expires: '],
 [/^Jarak dari harga Pine · TP1 (.+) · SL (.+) · Sebelum kos\.$/,'Distance from Pine price · TP1 $1 · SL $2 · Before costs.'],
 [/^Bacaan diterima /,'Reading received '],
 [/^Kod IB: (.+) • Assignment ini tidak boleh diubah selepas daftar\.$/,'IB code: $1 • This assignment cannot be changed after registration.'],
 [/^Sokongan (BUY|SELL)$/,'$1 support'],
 [/^Setup (BUY|SELL) · pelan Pine$/,'$1 setup · Pine plan'],
 [/^Setup (BUY|SELL) terakhir · tunggu pengesahan$/,'Last $1 setup · awaiting confirmation'],
 [/^Signal (BUY |SELL )?terakhir dah tamat$/,'Last $1signal has ended'],
 [/^Tunggu (SOP|pengesahan|semakan|candle susulan) (BUY|SELL)$/,(m,a,b)=>'Wait for '+b+' '+({SOP:'SOP',pengesahan:'confirmation',semakan:'review','candle susulan':'follow-up candle'}[a])],
 [/^Semak setup (BUY|SELL)$/,'Review $1 setup'],
 [/^Awas libas (BUY|SELL)$/,'Whipsaw warning · $1'],
 [/^Bacaan sokongan Pine · M(\d+)$/,'Pine supporting readings · M$1'],
 [/^TUNGGU DATA TF(\d+)$/,'WAITING FOR TF$1 DATA'],
 [/^SOP LENGKAP (BUY|SELL)$/,'SOP COMPLETE $1'],
 [/^TF(\d+) · MENUNGGU$/,'TF$1 · WAITING'],
 [/^Feed TF(\d+) belum diterima untuk (\w+)\.$/,'TF$1 feed not yet received for $2.'],
 [/^Menyambung (\w+)…$/,'Connecting to $1…'],
 [/^(HEMA|WaveTrend|HEMA dan WaveTrend) melawan (BUY|SELL); awas libas\.$/,(m,a,b)=>a.replace(' dan ',' and ')+' opposes '+b+'; whipsaw risk.'],
 [/^Belum lulus: (.+)\.$/,'Not yet passed: $1.'],
 [/^SOLID dah muncul\. Pine belum sahkan entry\.$/,'SOLID appeared. Pine has not confirmed entry.'],
 [/^Tunggu SOP lulus untuk setup ini\.$/,'Wait for this setup to pass SOP.'],
 [/^Bacaan Pine terakhir(.*)\. Tunggu data baharu sebelum entry\.$/,'Last Pine reading$1. Wait for new data before entry.'],
 [/^Tunggu SOLID baharu dan SOP lulus pada timeframe ini\.$/,'Wait for a new SOLID and SOP confirmation on this timeframe.'],
 [/^Semak candle terkini pada carta\. Tunggu SOLID (BUY|SELL) aktif dan SOP lulus semula\.$/,'Check the latest chart candle. Wait for an active $1 SOLID and SOP confirmation.'],
 [/^SOLID dan SOP lulus\. Bacaan Pine menyokong arah (BUY|SELL)\.$/,'SOLID and SOP pass. Pine supports $1.'],
 [/^Harga Pine terakhir · TF/,'Last Pine price · TF'],
 [/\b(\d+)s lalu$/,'$1s ago'],
 [/^Anggaran (\d+) minit daripada ATR dan struktur searah\. Paras TP penuh di bawah\.$/,'$1-minute estimate from ATR and directional structure. Full TP levels below.'],
 [/^([\d.]+) rekod$/,'$1 records'],
 [/^([\d.]+) signal$/,'$1 signals'],
 [/^Feed · Lulus$/,'Feed · Pass'],
 [/^(SOLID|SOP|Feed) · Tunggu$/,'$1 · Wait'],
 [/^(SOLID|SOP) · Lulus$/,'$1 · Pass'],
 [/^Layer aktif: (.+)$/,'Active layers: $1'],
 [/^Plan terakhir • /,'Last plan • '],
 [/^Plan trade • /,'Trade plan • '],
 [/^Bentuk HEMA: /,'HEMA shape: '],
 [/^Halangan harga terdekat: /,'Nearest price obstacle: '],
 [/^TP(\d+) ÷ jumlah signal$/,'TP$1 ÷ total signals'],
 [/^Rekod signal([ ·•].*)$/,'Signal records$1'],
 [/^Skor MTF$/,'MTF score'],
 [/^Pine TF(\d+) · /,'Pine TF$1 · '],
 [/^ELAK ENTRY · (BUY|SELL)$/,'AVOID ENTRY · $1'],
 [/^RISIKO SL TINGGI · (BUY|SELL)$/,'HIGH SL RISK · $1'],
 [/^BERHATI-HATI · (BUY|SELL)$/,'CAUTION · $1'],
 [/^SETUP TAMAT · (BUY|SELL)$/,'SETUP ENDED · $1'],
 [/^ARAH BERCANGGAH · (BUY|SELL)$/,'CONFLICTING DIRECTION · $1'],
 [/^TP1 BELUM MEYAKINKAN · (BUY|SELL)$/,'TP1 NOT WELL SUPPORTED · $1'],
 [/^TUNGGU SOP · (BUY|SELL)$/,'WAIT FOR SOP · $1']
 ];
 function translate(s){if(typeof s!=='string'||!s.trim())return s;const key=norm(s);let result=exact.get(key);if(result===undefined){for(const [re,replacement] of patterns){if(re.test(key)){result=key.replace(re,replacement);break;}}}
 if(result===undefined){
  const segments=key.split(/(?<=[.!?])\s+|\s+·\s+/);
  if(segments.length>1){
   // Preserve separators and only replace complete recognized pieces.
   const pieces=key.split(/((?<=[.!?])\s+|\s+·\s+)/);
   let changed=false;
   result=pieces.map((piece,i)=>{if(i%2)return piece;const translated=translate(piece);if(translated!==piece)changed=true;return translated;}).join('');
   if(!changed)return s;
  }else return s;
 }return s.match(/^\s*/)[0]+result+s.match(/\s*$/)[0];}

 // Aurora has its own plain-language vocabulary. No signal code or order value is changed.
 const auroraRows = "Apa perlu buat|Apa perlu buat|What to do\nSemak semula bila|Semak semula bila|When to review\nBacaan semasa belum tersedia.|Bacaan semasa belum tersedia.|Live readings are unavailable.\nTunggu kemas kini Pine.|Tunggu kemas kini Pine.|Wait for a Pine update.\nSemak semula apabila feed diterima.|Semak semula apabila feed diterima.|Review when the feed resumes.\nBacaan risiko sedang diperiksa semula.|Bacaan risiko sedang diperiksa semula.|Risk is being reassessed.\nIndikator melawan arah setup.|Indikator melawan arah setup.|Indicators oppose the setup direction.\nRisiko setup tinggi.|Risiko setup tinggi.|Setup risk is high.\nTangguh entry baharu.|Tangguh entry baharu.|Hold off on a new entry.\nSemak semula apabila risiko reda dan SOP lulus.|Semak semula apabila risiko reda dan SOP lulus.|Review when risk eases and entry conditions pass.\nSignal sebelumnya sudah luput.|Signal sebelumnya sudah luput.|The previous signal expired.\nPelan masih menunggu pengesahan.|Pelan masih menunggu pengesahan.|The plan is pending confirmation.\nTunggu setup aktif.|Tunggu setup aktif.|Wait for an active setup.\nSemak semula apabila SOLID baharu muncul dan SOP lulus.|Semak semula apabila SOLID baharu muncul dan SOP lulus.|Review when a new SOLID appears and entry conditions pass.\nSOLID aktif belum dikesan.|SOLID aktif belum dikesan.|No active SOLID found.\nTunggu SOLID pada timeframe ini.|Tunggu SOLID pada timeframe ini.|Wait for SOLID on this timeframe.\nSemak semula apabila SOLID muncul.|Semak semula apabila SOLID muncul.|Review when SOLID appears.\nSOLID dikesan. SOP belum lulus.|SOLID dikesan. SOP belum lulus.|SOLID detected. Entry conditions are pending.\nPantau setup ini. Entry belum sedia.|Pantau setup ini. Entry belum sedia.|Watch this setup. Entry is pending.\nBila kad bertukar kepada STRONG, semak paras entry dan SL.|Bila kad bertukar kepada STRONG, semak paras entry dan SL.|Review entry and SL levels when the card turns STRONG.\nPelan Pine belum sepadan dengan setup aktif.|Pelan Pine belum sepadan dengan setup aktif.|The Pine plan differs from the active setup.\nTunggu semakan pelan.|Tunggu semakan pelan.|Wait for plan confirmation.\nSemak semula apabila arah dan paras pelan sepadan.|Semak semula apabila arah dan paras pelan sepadan.|Review when direction and plan levels match.\nSebahagian bacaan belum lengkap.|Sebahagian bacaan belum lengkap.|Some readings are missing.\nTunggu indikator lengkap.|Tunggu indikator lengkap.|Wait for the remaining readings.\nSemak semula apabila data Pine mencukupi.|Semak semula apabila data Pine mencukupi.|Review when Pine has enough data.\nSOP lulus dan indikator menyokong arah setup.|SOP lulus dan indikator menyokong arah setup.|Entry conditions passed and indicators support the setup.\nSemak harga entry, SL, TP1 dan spread.|Semak harga entry, SL, TP1 dan spread.|Check entry price, SL, TP1 and spread.\nSemak semula jika harga berubah atau status entry luput.|Semak semula jika harga berubah atau status entry luput.|Review if price moves or entry eligibility expires.\nBacaan indikator bercampur.|Bacaan indikator bercampur.|Indicator readings are mixed.\nSokongan setup belum cukup kuat.|Sokongan setup belum cukup kuat.|Setup support is still weak.\nTunggu pengesahan tambahan.|Tunggu pengesahan tambahan.|Wait for further confirmation.\nSemak semula apabila indikator searah dan ruang ke TP1 mencukupi.|Semak semula apabila indikator searah dan ruang ke TP1 mencukupi.|Review when indicators align and there is enough room to TP1.\nStruktur harga|Struktur harga|Price structure\nTUNGGU CANDLE TUTUP|TUNGGU CANDLE TUTUP|WAITING FOR CANDLE CLOSE\nSEMAK PERUBAHAN ARAH|SEMAK PERUBAHAN ARAH|CHECKING TREND CHANGE\nCANDLE DISAHKAN|CANDLE DISAHKAN|CANDLE CONFIRMED\nAWAS LIBAS|AWAS LIBAS|WHIPSAW WARNING\nTunggu satu lagi candle sehala.|Tunggu satu lagi candle sehala.|Waiting for another candle in the same direction.\nMomentum semasa melawan arah utama.|Momentum semasa melawan arah utama.|Live momentum opposes the main trend.\nTunggu bacaan risiko reda.|Tunggu bacaan risiko reda.|Waiting for risk to ease.\nAnalisis live · data Pine / MT5 sebenar · paparan sahaja|Analisis live · data Pine / MT5 sebenar · paparan sahaja|Live analysis · real Pine / MT5 data · view only\nDashboard asal · paparan sahaja|Dashboard asal · paparan sahaja|Classic dashboard · view only\nTREND BUY|TREND BUY|BUY TREND\nTREND SELL|TREND SELL|SELL TREND\nLIBAS BUY|LIBAS BUY|COUNTERTREND BUY\nLIBAS SELL|LIBAS SELL|COUNTERTREND SELL\nHEMA, WaveTrend, momentum dan trend TF lain searah.|HEMA, WaveTrend, momentum dan trend TF lain searah.|HEMA, WaveTrend, momentum and other timeframe trend agree.\nBacaan Pine menunjukkan market mendatar.|Bacaan Pine menunjukkan market mendatar.|Pine indicates a ranging market.\nTREND SEKARANG|TREND SEKARANG|CURRENT TREND\nJANGKAAN TREND|JANGKAAN TREND|TREND OUTLOOK\nINDIKATOR TREND SEMASA|INDIKATOR TREND SEMASA|CURRENT TREND INDICATORS\nTREND NAIK|TREND NAIK|UPTREND\nTREND TURUN|TREND TURUN|DOWNTREND\nTREND BELUM JELAS|TREND BELUM JELAS|UNCLEAR TREND\nTF1 / TF3 TAK SEAARAH|TF1 / TF3 TAK SEAARAH|TF1 / TF3 DISAGREE\nTrend pendek dan trend besar bercanggah.|Trend pendek dan trend besar bercanggah.|Shorter and longer trends disagree.\nAWAS PULLBACK|AWAS PULLBACK|PULLBACK RISK\nMomentum tengah lawan trend HEMA.|Momentum tengah lawan trend HEMA.|Momentum is against the HEMA trend.\nTREND KUAT|TREND KUAT|STRONG TREND\nTREND BELUM KUAT|TREND BELUM KUAT|WEAK TREND\nHEMA TF1, TF3, WaveTrend dan momentum searah.|HEMA TF1, TF3, WaveTrend dan momentum searah.|HEMA TF1, TF3, WaveTrend and momentum agree.\nTunggu indikator lain searah.|Tunggu indikator lain searah.|Wait for other indicators to agree.\nHEMA belum menunjukkan arah jelas.|HEMA belum menunjukkan arah jelas.|HEMA has no clear direction.\nHEMA dan momentum belum lengkap.|HEMA dan momentum belum lengkap.|HEMA and momentum readings are incomplete.\nDATA BELUM LENGKAP|DATA BELUM LENGKAP|INCOMPLETE DATA\nTunggu forecast Pine untuk timeframe ini.|Tunggu forecast Pine untuk timeframe ini.|Waiting for Pine forecast for this timeframe.\nARAH BERCAMPUR|ARAH BERCAMPUR|MIXED DIRECTION\nForecast dan jangkaan 3 candle tak searah.|Forecast dan jangkaan 3 candle tak searah.|Forecast and next three candles disagree.\nCENDERUNG NAIK|CENDERUNG NAIK|LEANING UP\nCENDERUNG TURUN|CENDERUNG TURUN|LEANING DOWN\nBACAAN SEAARAH|BACAAN SEAARAH|READINGS AGREE\nAda potensi trend sambung.|Ada potensi trend sambung.|Possible trend continuation.\nAda potensi pullback atau reversal.|Ada potensi pullback atau reversal.|Possible pullback or reversal.\nArah HEMA belum jelas.|Arah HEMA belum jelas.|HEMA direction is unclear.\nPine belum nampak arah seterusnya yang jelas.|Pine belum nampak arah seterusnya yang jelas.|Pine has no clear forward direction.\nBELUM KUAT|BELUM KUAT|WEAK SUPPORT\nBacaan belum cukup untuk sahkan arah.|Bacaan belum cukup untuk sahkan arah.|Insufficient agreement to confirm direction.\nTunggu update Pine sebelum guna jangkaan ini.|Tunggu update Pine sebelum guna jangkaan ini.|Wait for Pine updates before relying on this outlook.\nTunggu update Pine untuk arah market semasa.|Tunggu update Pine untuk arah market semasa.|Waiting for Pine updates for current direction.\nTimeframe pilihan belum ada bacaan HEMA.|Timeframe pilihan belum ada bacaan HEMA.|No HEMA reading for selected timeframe.\nTF1 SAHAJA|TF1 SAHAJA|TF1 ONLY\nTF3 SAHAJA|TF3 SAHAJA|TF3 ONLY\nForecast Pine|Forecast Pine|Pine forecast\n3 candle|3 candle|3 candles\nJangkaan arah, bukan signal entry atau jaminan profit.|Jangkaan arah, bukan signal entry atau jaminan profit.|Directional outlook, not an entry signal or profit guarantee.\nScanner Entry|Cari setup|Entry scanner\nMARKET PHASE INTELLIGENCE|MARKET SEKARANG|MARKET CONDITIONS\nKEADAAN SETUP · OVERALL ANALYSIS|SETUP KUAT KE TAK?|OVERALL SETUP HEALTH\nCommand Center|Analisis market|Market overview\nAI FUSION MAP|CHECK SEMUA INDIKATOR|COMBINED ANALYSIS\nBukti Keputusan AI|Kenapa setup ni?|Setup confirmation\nGabungan analisis sebenar|Semakan setup|Setup confirmation factors\nGabungan peraturan teknikal, bukan neural model.|8 indikator digabungkan. Bukan jaminan profit.|Combines 8 technical readings, not a certain prediction.\nMARKET RADAR|ARAH MARKET|INDICATOR DIRECTION\nRadar Pergerakan|Trend check|Direction check\nRadar faktor analisis|Trend check|Indicator direction check\nStrategi AI|Apa nak buat?|Suggested action\nPeluang entry|Boleh entry?|Entry status\nRisiko market|Risiko market|Current risk\nExit Intelligence|Bila nak exit?|Position exit guide\nHOLD|HOLD|HOLD\nWASPADA|WASPADA|CAUTION\nSECURE|SECURE PROFIT|LOCK PROFIT\nEXIT|EXIT|EXIT\nPeak sejak dipantau|Profit paling tinggi|Peak profit\nBeta · bukan auto close.|Panduan sahaja. Tak auto close.|Guidance only · does not close orders.\nMeter aktif selepas TP1 tercapai.|Meter aktif bila setup dah hit TP1.|Active after the setup reaches TP1.\nMeter aktif selepas setup SOP yang sah mencapai TP1.|Meter aktif bila setup sah dah hit TP1.|Active after a valid setup reaches TP1.\nSETUP ENTRY BELUM AKTIF|SETUP BELUM AKTIF|SETUP NOT ACTIVE\nSTRONG|STRONG|STRONG\nNEUTRAL|NEUTRAL|NEUTRAL\nWEAK|WEAK|WEAK\nCONTINUATION|TREND SAMBUNG|TREND CONTINUATION\nPULLBACK|PULLBACK|PULLBACK\nREVERSAL RISK|AWAS REVERSAL|REVERSAL RISK\nSIDEWAYS|SIDEWAY|SIDEWAYS\nTUNGGU FEED|TUNGGU DATA|WAIT FOR DATA\nTUNGGU FEED BAHARU|TUNGGU UPDATE|WAIT FOR NEW DATA\nELAK ENTRY|JANGAN ENTRY|AVOID ENTRY\nTUNGGU PULLBACK|TUNGGU PULLBACK|WAIT FOR PULLBACK\nTUNGGU ARAH|TUNGGU TREND JELAS|WAIT FOR CLEAR DIRECTION\nTREND FOLLOWING|IKUT TREND|FOLLOW THE TREND\nTUNGGU SOP|TUNGGU SOP LULUS|WAIT FOR CONDITIONS\nBELUM AKTIF|BELUM AKTIF|NOT ACTIVE\nBELUM DISAHKAN|BELUM CONFIRM|NOT CONFIRMED\nCALON SAH|SETUP CONFIRM|VALID SETUP\nBERSYARAT|SOP BELUM LULUS|CONDITIONS PENDING\nTINGGI|TINGGI|HIGH\nSEDERHANA|SEDERHANA|MODERATE\nTERKAWAL|TERKAWAL|CONTROLLED\nSEMAK|SEMAK|CHECK\nPELAN TERAKHIR|PELAN TERAKHIR|LAST PLAN\nBELUM JELAS|BELUM JELAS|UNCLEAR\nHARGA LIVE · PINE|HARGA LIVE|LIVE PRICE\nHARGA TERAKHIR|HARGA TERAKHIR|LAST PRICE\nSNAPSHOT PINE|DATA LIVE|LIVE DATA\nMENUNGGU KEMAS KINI|TUNGGU UPDATE|WAITING FOR UPDATE\nMENUNGGU FEED PINE|TUNGGU DATA PINE|WAITING FOR PINE DATA\nWASPADA · RISIKO TINGGI|AWAS · RISIKO TINGGI|CAUTION · HIGH RISK\nArah analisis stabil · Pine|Arah market|Market direction\nFeed belum tersedia.|Data belum masuk.|Data has not arrived.\nTunggu feed Pine baharu.|Tunggu update baru.|Wait for new data.\nKemas kini terakhir · tunggu feed baharu untuk entry.|Setup terakhir kekal. Tunggu update baru sebelum entry.|Last analysis. Wait for new data before entry.\nSkor teknikal bukan kelulusan entry; analisis arah atau risiko bercanggah.|Skor tinggi tak semestinya setup kuat. Indikator tak searah atau risiko tinggi.|A high score does not confirm a strong setup. Direction or risk conflicts.\nSOP dan faktor teknikal searah; semak harga dan risiko.|SOP dah lulus, indikator searah. Check price dan risiko dulu.|Conditions passed and indicators agree. Check price and risk.\nAda input Pine belum lengkap; jangan anggap skor sebagai pengesahan.|Data belum lengkap. Jangan entry sebab skor tinggi saja.|Data is incomplete. Do not enter on score alone.\nData Pine belum tersedia; pelan terakhir sahaja.|Data baru belum masuk. Setup terakhir kekal.|New data unavailable. The last plan is retained.\nPengesahan keseluruhan belum lengkap.|Setup belum confirm.|Setup conditions are incomplete.\nArah setup belum tersedia.|Arah setup belum jelas.|Setup direction is unclear.\nTiada bacaan indikator; pelan lama bukan signal aktif.|Data belum masuk. Setup lama belum aktif.|Indicator data unavailable. The last plan is not an active entry.\nHEMA timeframe dan momentum bercanggah.|Trend dan momentum tak searah.|Trend and momentum disagree.\nBacaan pasaran mendatar.|Market tengah sideway.|Price is ranging.\nHEMA dan momentum searah.|Trend dan momentum searah.|Trend and momentum agree.\nTrend HEMA searah; momentum belum searah.|Trend masih sama, momentum tengah lawan arah.|Trend is unchanged, but momentum is weak or disagrees.\nFasa arah belum dapat disahkan.|Market belum ada arah jelas.|Market direction is unclear.\nHijau sokong · merah lawan · amber neutral · kelabu tiada data.|Hijau: searah · Merah: lawan · Kuning: neutral · Kelabu: tiada data|Green: supports · Red: opposes · Yellow: neutral · Grey: no data\nHijau BUY · merah SELL · kuning neutral · kelabu tiada data.|Hijau BUY · merah SELL · kuning neutral · kelabu tiada data.|Green BUY · red SELL · yellow neutral · grey no data.\nReaksi harga|Reaksi harga|Price reaction\nRisiko|Risiko|Risk\nForecast|Jangkaan price|Price outlook\nMTF|Trend TF lain|Other TF trend\nTrend MTF|Trend TF lain|Other timeframe trend\nSkor MTF|Skor trend TF lain|Other timeframe trend score\nChop Index|Market sideway (Chop)|Choppiness index\nJangkaan reaksi harga|Price nak ke mana?|Possible price reaction\nJarak ke TP seterusnya|Berapa lagi nak hit TP?|Distance to next TP\nJarak ke SL Pine asal|Berapa jauh dari SL?|Distance to original SL\nPotensi tembus ke atas|Price mungkin break resistance|May break above resistance\nPotensi tembus ke bawah|Price mungkin break support|May break below support\nArah belum jelas|Arah market belum jelas|Direction unclear\nInput belum diterima|Data belum masuk|Data not received\nTunggu feed|Tunggu data|Wait for data\nSL DILEPASI PADA BACAAN TERAKHIR|HARGA TERAKHIR LEPAS SL|LAST PRICE PASSED SL\nPELAN TERBATAL|SETUP BATAL|PLAN INVALIDATED\nLEPAS / SENTUH SL|HIT / LEPAS SL|SL TOUCHED / PASSED\nBacaan sokongan Pine|Check indikator|Indicator readings\nBukti Pine|Check indikator|Indicator details\nUlasan dan bukti setup|Kenapa setup ni?|Setup details\nApa perlu tunggu atau semak|Apa nak buat?|What should I do?\nPerkara penting trader kena alert|Trader kena alert|Important warning\nKekuatan setup|Kekuatan setup|Setup strength\nSKOR TEKNIKAL|SKOR SETUP|SETUP SCORE\nTiada signal pilihan sekarang|Belum ada setup confirm|No valid setup now\nTunggu setup yang lulus SOP, disokong indikator dan mempunyai ruang ke TP1.|Tunggu SOP lulus dan price ada ruang nak hit TP1.|Wait until entry conditions pass and there is enough room to TP1.\nEntry pelan terakhir|Entry terakhir|Last entry level\nCalon entry Pine · belum sah|Calon entry · belum confirm|Potential entry · not confirmed\nTunggu SOLID baharu dan SOP lulus pada timeframe ini.|Tunggu SOLID baru dan SOP lulus.|Wait for a new SOLID and entry conditions to pass.\nParas calon Pine, belum sah untuk entry.|Setup ada, tapi belum confirm entry.|Potential setup, not confirmed for entry.\nPelan terakhir dikekalkan sebagai menunggu kemas kini.|Setup terakhir kekal sampai update baru.|Last plan stays until an update arrives.\nPelan Pine · menunggu kemas kini, belum sah untuk entry.|Setup masih ada, tapi entry belum confirm.|Plan remains displayed. Entry not confirmed.\nData Pine lewat.|Data belum update.|Data has not been updated.\nBacaan Pine terakhir · tunggu kemas kini.|Bacaan terakhir. Tunggu update.|Last reading. Awaiting update.\nData Pine belum segar.|Data belum update.|Data has not been updated.\nTiada data untuk menilai setup.|Data setup belum masuk.|Setup data unavailable.\nTunggu Pine hantar bacaan pertama.|Tunggu data Pine masuk.|Wait for the first Pine reading.\nBelum ada bacaan setup|Belum ada setup|Setup unavailable\nHarga bergerak sehala|Market tengah trending|Price is trending\nArah sedang terbentuk|Trend tengah terbentuk|Trend is forming\nHarga berulang-alik|Market tengah sideway|Price is ranging\nHarga masih bergerak dalam julat.|Market masih sideway.|Price remains in a range.\nHEMA dan WaveTrend belum menyokong arah skor yang sama.|HEMA dan WaveTrend tak searah.|HEMA and WaveTrend disagree on direction.\nPerbezaan skor masih kecil atau sokongan arah belum cukup kuat.|BUY dan SELL masih hampir sama kuat.|BUY and SELL support is still close.\nSkor, HEMA dan WaveTrend menyokong arah yang sama.|Skor, HEMA dan WaveTrend semua searah.|Score, HEMA and WaveTrend agree.\nJangkaan tiga candle · stabil|Jangkaan 3 candle|Next 3 candles\nForecast · stabil|Jangkaan arah|Direction outlook\nJulat harga anggaran|Range price dijangka|Estimated price range\nHalangan searah setup|Support / resistance terdekat|Nearest support / resistance\nArah pasaran · stabil|Arah market|Market direction\nJangkaan pergerakan harga|Jangkaan price|Price outlook\nKeadaan market dan entry|Market dan entry|Market and entry\nAdmin beta · data Pine / MT5 sebenar · paparan sahaja|Admin · data sebenar Pine dan MT5 · paparan sahaja|Admin · real Pine and MT5 data · view only\nDashboard asal ↗|Dashboard asal ↗|Classic dashboard ↗\nDashboard asal untuk kawalan trade|Dashboard asal untuk kawalan trade|Classic dashboard for trading controls\nPanel Admin ↗|Panel Admin ↗|Admin panel ↗\nSistem status|Status sistem|System status\nSistem Status|Status sistem|System status\nLogout|Log keluar|Log out\nOPEN POSITION|OPEN POSITION|OPEN POSITIONS\nFLOATING P/L|FLOATING P/L|FLOATING P/L\nFLOATING P/L · MT5 AKAUN SENDIRI|FLOATING P/L MT5|MT5 FLOATING P/L\nFloating P/L MT5|Floating P/L MT5|MT5 floating P/L\nSnapshot posisi MT5|Posisi MT5|MT5 positions\nMenunggu snapshot MT5|Tunggu data MT5|Waiting for MT5 data\nPAPAR BACAAN TERAKHIR|DATA TERAKHIR|LAST DATA\nCANDLE LIVE|CANDLE LIVE|LIVE CANDLE\nDATA TERAKHIR|DATA TERAKHIR|LAST DATA\nCANDLE TUTUP|CANDLE TUTUP|CANDLE CLOSED\nTUNGGU FEED|TUNGGU DATA|WAITING FOR FEED\nWarna candle Pine|Warna candle Pine|Pine candle colors\nLabel Pine|Label Pine|Pine labels\nPelan|Pelan|Plan\nHarga terakhir|Harga terakhir|Last price\nPelan terakhir|Pelan terakhir|Last plan\nData lewat|Data lewat|Delayed data\nTunggu setup baharu; bukan entry aktif.|Tunggu setup baru; belum aktif.|Wait for a new setup; not active.\nPelan indikator, bukan pengesahan order MT5.|Pelan indikator, bukan order MT5.|Indicator plan, not MT5 order confirmation.\nBacaan terakhir · bukan signal live.|Bacaan terakhir, bukan signal aktif.|Last reading, not an active signal.\nBacaan indikator · bukan posisi MT5.|Bacaan indikator, bukan posisi MT5.|Indicator reading, not an MT5 position.\nTiada auto close.|Tidak tutup order automatik.|No automatic order closing.\nStrong Bull|BUY kuat|Strong bullish\nStrong Bear|SELL kuat|Strong bearish\nMild Bull|BUY lemah|Mild bullish\nMild Bear|SELL lemah|Mild bearish\nBullish|Cenderung BUY|Bullish\nBearish|Cenderung SELL|Bearish\nBULLISH|CENDERUNG BUY|BULLISH\nBEARISH|CENDERUNG SELL|BEARISH\nUP|NAIK|UP\nDOWN|TURUN|DOWN\nRehat|Rehat|Paused\nANALISIS · SETIAP 2 MIN|STATUS DATA PINE|PINE DATA STATUS\nHARGA LIVE|HARGA LIVE|LIVE PRICE\nSOKONG|SOKONG|SUPPORT\nFUSION|ANALISIS|ANALYSIS";
 const directionRows=[
  ['BUY DAN SELL BERCAMPUR', 'MIXED BUY AND SELL READINGS'],
  ['PASARAN MENDATAR', 'RANGING MARKET'],
  ['INDIKATOR BERCAMPUR', 'MIXED INDICATOR READINGS'],
  ['MENUNGGU BACAAN PERTAMA', 'WAITING FOR FIRST READING'],
  ['HEMA MENDATAR', 'FLAT HEMA'],
  ['Bacaan HEMA mendatar.', 'The HEMA reading is flat.'],
  ['JANGKAAN MENDATAR', 'FLAT OUTLOOK'],
  ['DIJANGKA MENDATAR', 'RANGE EXPECTED'],
  ['Bacaan jangkaan Pine mendatar.', 'Pine forecasts a range.'],
  ['MENDATAR', 'FLAT'],
  ['BACAAN INDIKATOR', 'INDICATOR READINGS'],
  ['ARAH BELUM DISAHKAN', 'DIRECTION NOT CONFIRMED'],
  ['AWAS LIBAS TADI', 'PREVIOUS WHIPSAW WARNING'],
  ['BELUM KUAT TADI', 'PREVIOUSLY WEAK'],
  ['Bacaan terakhir. Kekuatan semasa belum disahkan.', 'Last reading. Current strength is unconfirmed.'],
  ['Entry asal dah tamat.', 'The original entry window ended.'],
  ['SOP entry lulus.', 'Entry conditions passed.'],
  ['Entry belum disahkan.', 'Entry is not confirmed.'],
  ['Harga sentuh SL pelan.', 'Price touched the plan SL.'],
  ['Harga dah melawan arah pelan hingga ke SL.', 'Price moved against the plan to its SL.'],
  ['Harga mula melawan arah setup, momentum belum menyokong.', 'Price is moving against the setup and momentum is not backing it.'],
  ['Harga, HEMA TF1/TF3, WaveTrend dan momentum searah.', 'Price, HEMA TF1/TF3, WaveTrend and momentum all align.'],
  ['Harga, momentum atau skor belum cukup menyokong setup.', 'Price, momentum or score does not sufficiently support the setup.'],
  ['Ini pergerakan harga pada pelan yang dipaparkan.','This is price movement against the displayed plan.'],
  ['SEMAK POSISI MT5', 'CHECK MT5 POSITIONS'],
  ['SEMAK BUY DAN SELL', 'CHECK BUY AND SELL'],
  ['MT5 · posisi bercampur', 'MT5 · mixed positions'],
  ['Panduan sebelum TP1', 'Guide before TP1'],
  ['SEBELUM TP1','BEFORE TP1'],
  ['Jika ada posisi, semak SL dan TP1 di MT5.', 'For open positions, check SL and TP1 in MT5.'],
  ['Bila ada posisi, semak SL dan TP1. Meter bermula selepas TP1.', 'For open positions, check SL and TP1. The meter becomes active after TP1.'],
  ['Bacaan posisi dah lewat. Semak harga, SL dan TP1 di MT5.', 'Position data is late. Check price, SL and TP1 in MT5.'],
  ['Semak SL dan TP1 setiap posisi di MT5.', 'Check SL and TP1 for each position in MT5.'],
  ['SL PELAN DISENTUH', 'PLAN SL TOUCHED'],
  ['Semak posisi sendiri di MT5. Pelan ini tamat sebelum TP1.', 'Check your positions in MT5. This plan ended before TP1.'],
  ['Semak SL aktif dan jarak ke TP1. Meter selepas TP1.', 'Check active SL and distance to TP1. The meter activates after TP1.'],
  ['TP1 belum dapat disahkan. Semak paras TP1 dan SL asal.', 'TP1 is unconfirmed. Check the original SL and TP1 levels.'],
  ['PANDUAN EXIT TERAKHIR', 'LAST EXIT GUIDANCE'],
  ['Semak harga dan SL semasa sebelum buat keputusan.', 'Check current price and SL before making a decision.'],
  ['TP1 DAH CAPAI', 'TP1 REACHED'],
  ['Analisis arah sedang lewat. Semak floating P/L dan SL aktif di MT5.', 'Directional analysis is delayed. Check floating P/L and active SL in MT5.'],
  ['Semak floating P/L dan SL aktif di MT5. Bacaan arah belum lengkap.', 'Check floating P/L and active SL in MT5. Directional data is incomplete.'],
  ['Apa perlu buat sekarang','What to do now'],
  ['PANDUAN TERAKHIR','LAST GUIDANCE'],
  ['Tahan entry baru sampai setup disahkan semula.','Hold off on a new entry until the setup is confirmed again.'],
  ['KEKUATAN SETUP & RISIKO LIBAS', 'SETUP STRENGTH & WHIPSAW RISK'],
  ['JANGAN ENTRY AWAL', 'WAIT BEFORE ENTERING'],
  ['Jangan entry awal.', 'Wait before entering.'],
  ['Kekuatan BUY atau SELL belum dapat disahkan.', 'BUY or SELL setup strength is not confirmed.'],
  ['Semak bila HEMA, WaveTrend dan momentum searah.', 'Review when HEMA, WaveTrend and momentum align.'],
  ['AWAS LIBAS', 'WHIPSAW RISK'],
  ['KUAT TADI', 'PREVIOUSLY STRONG'],
  ['KUAT', 'STRONG'],
  ['BELUM KUAT', 'WEAK SUPPORT'],
  ['SETUP DAH TAMAT', 'SETUP ENDED'],
  ['Bacaan terakhir. Risiko semasa belum disahkan.', 'Last reading. Current risk is unconfirmed.'],
  ['Bacaan terakhir. Tunggu pengesahan semasa.', 'Last reading. Wait for current confirmation.'],
  ['Harga sudah sentuh TP1 atau SL.', 'Price has already reached TP1 or SL.'],
  ['Semak bila ada setup baru.', 'Review when a new setup appears.'],
  ['Pine kesan market berulang-alik.', 'Pine detected a choppy market.'],
  ['Amaran risiko belum reda.', 'The risk warning is still active.'],
  ['Trend atau momentum bercanggah.', 'Trend or momentum readings disagree.'],
  ['Tunggu setup BUY atau SELL yang jelas.', 'Wait for a clear BUY or SELL setup.'],
  ['Pelan dan arah setup belum sepadan.', 'The plan and setup direction do not match yet.'],
  ['Harga belum bergerak searah setup.', 'Price is not moving with the setup yet.'],
  ['Trend dan momentum searah. Laluan ke TP1 disokong.', 'Trend and momentum align. Readings support a move toward TP1.'],
  ['Semak semula jika momentum mula melawan.', 'Review if momentum turns against the setup.'],
  ['Bacaan penting belum cukup untuk sahkan arah.', 'Key readings are missing for direction confirmation.'],
  ['Syarat entry atau sokongan ke TP1 belum cukup.', 'Entry conditions or support toward TP1 are insufficient.'],
  ['BACAAN SEMASA', 'CURRENT READING'],
  ['BACAAN TERAKHIR', 'LAST READING'],
  ['PENGESAHAN MASIH DIPERLUKAN', 'CONFIRMATION STILL NEEDED'],
  ['SETUP ENTRY BARU', 'NEW ENTRY SETUP'],
  ['ENTRY BARU BELUM SAH', 'NEW ENTRY NOT CONFIRMED'],
  ['Data setup Pine belum dikemas kini.', 'Pine setup data has not updated.'],
  ['Tunggu setup baru disahkan.', 'Wait for a new setup to be confirmed.'],
  ['Semak bila data setup masuk.', 'Review when new setup data arrives.'],
  ['Tahan dulu entry baru.', 'Hold off on a new entry.'],
  ['Pantau harga. Tahan dulu entry baru.', 'Watch the price. Hold off on a new entry.'],
  ['Harga sekarang', 'Current price'],
  ['Posisi MT5 sekarang', 'Current MT5 positions'],
  ['TUNGGU HARGA LIVE', 'WAITING FOR LIVE PRICE'],
  ['HARGA NAIK', 'PRICE RISING'],
  ['HARGA TURUN', 'PRICE FALLING'],
  ['HARGA TAK BERUBAH', 'PRICE STEADY'],
  ['STATUS MT5 BELUM TERSEDIA', 'MT5 STATUS UNAVAILABLE'],
  ['TIADA POSISI TERBUKA', 'NO OPEN POSITIONS'],
  ['POSISI BUY TERBUKA', 'BUY POSITION OPEN'],
  ['POSISI SELL TERBUKA', 'SELL POSITION OPEN'],
  ['POSISI BUY DAN SELL TERBUKA', 'BUY AND SELL POSITIONS OPEN'],
  ['ADA POSISI TERBUKA', 'POSITIONS OPEN'],
  ['ARAH BELUM JELAS','NO CLEAR DIRECTION'],
  ['TIADA SETUP AKTIF','NO ACTIVE SETUP'],
  ['ENTRY BELUM SAH','ENTRY NOT CONFIRMED'],
  ['BELUM SAH','NOT CONFIRMED'],
  ['JANGAN ENTRY','HOLD OFF ON ENTRY'],
  ['RISIKO TINGGI','HIGH RISK'],
  ['Tahan dulu entry.','Hold off on entry.'],
  ['Tunggu setup baru.','Wait for a new setup.'],
  ['Signal BUY atau SELL belum muncul.','No BUY or SELL signal yet.'],
  ['Syarat entry belum lengkap.','Entry conditions are incomplete.'],
  ['Pantau harga, tahan dulu entry.','Watch the price and hold off on entry.'],
  ['Semak bila data baru masuk.','Review when new data arrives.'],
  ['Semak bila setup baru muncul.','Review when a new setup appears.'],
  ['Semak bila arah dan paras pelan sepadan.','Review when the direction and plan levels match.'],
  ['Semak bila kad papar setup BUY atau SELL sah.','Review when the card shows a confirmed BUY or SELL setup.'],
  ['Semak bila indikator searah dan ada ruang ke TP1.','Review when the indicators align and there is room to TP1.']
 ];
 const auroraWords=new Map(auroraRows.split('\n').concat(directionRows.map(([ms,en])=>[ms,ms,en].join('|'))).map(row=>{const [key,ms,en]=row.split('|');return [norm(key),{ms,en}];}));
 const auroraLower=new Map([...auroraWords].map(([key,value])=>[key.toLowerCase(),value]));
 const auroraRules=[
  [/^MARKET ALERT · MARKET SIDEWAY$/,'MARKET ALERT · MARKET SIDEWAY','MARKET ALERT · SIDEWAYS MARKET'],
  [/^Zon pelan disorok sementara\.$/,'Zon pelan disorok sementara.','Plan levels are temporarily hidden.'],
  [/^(\d+) sokong (BUY|SELL)$/,'$1 sokong $2','$1 support $2'],
  [/^Harga dah capai (TP[1-5])\.$/,'Harga dah capai $1.','Price reached $1.'],
  [/^HARGA DAH CAPAI (TP[1-5]|SL)$/,'HARGA DAH CAPAI $1','PRICE REACHED $1'],
  [/^Harga sudah di paras (TP[1-5]|SL) (pelan )?atau lebih jauh\.$/,'Harga sudah di paras $1 $2atau lebih jauh.','Price is at or beyond $1.'],

  [/^PANTAU (BUY|SELL)$/i,'PANTAU $1','MONITOR $1'],
  [/^posisi (BUY|SELL)$/i,'posisi $1','$1 position'],
  [/^pelan (BUY|SELL)$/i,'pelan $1','$1 plan'],
  [/^(HEMA TF[13]|WaveTrend|Momentum) melawan arah setup\.$/,'$1 melawan arah setup.','$1 opposes the setup.'],
  [/^(\d+) sokong$/,'$1 sokong','$1 support'],
  [/^(\d+) tiada arah$/,'$1 tiada arah','$1 without direction'],
  [/^SETUP (BUY|SELL) SAH$/,'SETUP $1 SAH','CONFIRMED $1 SETUP'],
  [/^CALON (BUY|SELL) · BELUM SAH$/,'CALON $1 · BELUM SAH','POTENTIAL $1 · NOT CONFIRMED'],
  [/^(\d+) lawan$/,'$1 lawan','$1 oppose'],
  [/^(\d+) belum diterima$/,'$1 tiada data','$1 unavailable'],
  [/^(\d+) bercanggah$/,'$1 lawan','$1 oppose'],
  [/^(\d+\/\d+) sokong$/i,'$1 sokong','$1 support'],
  [/^(\d+) posisi$/,'$1 posisi','$1 positions'],
  [/^(\d+)s lalu$/,'$1s lalu','$1s ago'],
  [/^Calon (BUY|SELL)$/,'Calon $1','Potential $1'],
  [/^Calon (BUY|SELL) dari Pine$/,'Calon $1','Potential $1 from Pine'],
  [/^Pelan (BUY|SELL) terakhir$/,'Pelan $1 terakhir','Last $1 plan'],
  [/^PELAN TERAKHIR (BUY|SELL)$/,'PELAN $1 TERAKHIR','LAST $1 PLAN'],
  [/^Pelan (BUY|SELL)$/,'Pelan $1','$1 plan'],
  [/^Tunggu (BUY|SELL)$/,'Tunggu $1','Wait for $1'],
  [/^Tunggu SOP (BUY|SELL)$/,'Tunggu SOP $1','Wait for $1 conditions'],
  [/^Awas libas (BUY|SELL)$/,'Awas harga berbalik $1','Whipsaw risk · $1'],
  [/^Bacaan sokongan Pine · M(\d+)$/,'Check indikator · M$1','Indicator readings · M$1'],
  [/^Harga Pine terakhir · TF(\d+)$/,'Harga terakhir · TF$1','Last price · TF$1'],
  [/^Pine TF(\d+)$/,'TF$1','TF$1'],
  [/^Lihat lebih banyak candle TF(\d+)$/,'Lihat lebih banyak candle TF$1','Show more TF$1 candles'],
  [/^Besarkan candle TF(\d+)$/,'Besarkan candle TF$1','Zoom in TF$1 candles'],
  [/^Reset zoom chart TF(\d+)$/,'Reset zoom TF$1','Reset TF$1 zoom'],
  [/^Candle (\w+) TF(\d+), ribbon HEMA dan paras pelan indikator$/,'Candle $1 TF$2, HEMA dan paras pelan',' $1 TF$2 candles, HEMA ribbon and plan levels'],
  [/^Chart indikator ZenCore TF(\d+)$/,'Carta ZenCore TF$1','ZenCore TF$1 chart'],
  [/^Timeframe pelan (XAUUSD|BTCUSD)$/,'Timeframe $1','$1 plan timeframe'],
  [/^Bacaan terakhir$/,'Update terakhir','Last update'],
  [/^Candle disahkan (.+)$/,'Candle tutup $1','Closed candle $1'],
  [/^Bacaan awal · tunggu candle tutup (.+)$/,'Tunggu candle tutup $1','Awaiting candle close $1'],
  [/^Sejarah sejak server bermula$/,'Sejarah sejak server bermula','History since server startup'],
  [/^maksimum (\d+) jam\.$/,'maksimum $1 jam.','maximum $1 hours.'],
  [/^Candle: (\d+)$/,'Candle: $1','Candles: $1'],
  [/^Feed Pine: (.+)$/,'Feed Pine: $1','Pine feed: $1'],
  [/^Menunggu candle Pine TF(\d+)\. Tiada candle rekaan\.$/,'Tunggu candle Pine TF$1.','Waiting for Pine TF$1 candles.'],
  [/^SL pelan (.+)$/,'SL pelan $1','Plan SL $1'],
  [/^Skor Pine$/,'Skor Pine','Pine score'],
  [/^Tiada zone$/,'Tiada zon','No zone'],
  [/^(\d+\/16) · sokongan$/,'$1 sokongan','$1 support']
 ];
 function auroraText(s,lang){
  if(typeof s!=='string'||!s.trim())return s;
  const key=norm(s),mapped=auroraWords.get(key)??auroraLower.get(key.toLowerCase());
  let result=mapped?.[lang];
  if(result===undefined)for(const [re,ms,en] of auroraRules)if(re.test(key)){result=key.replace(re,lang==='en'?en:ms);break;}
  if(result===undefined){
   // Translate compound dynamic messages one piece at a time, retaining numbers and separators.
   const pieces=key.split(/(\s+·\s+|(?<=[.!?])\s+)/);
   if(pieces.length>1)result=pieces.map((piece,i)=>i%2?piece:auroraText(piece,lang)).join('');
   else result=lang==='en'?translate(key):key;
  }
  return s.match(/^\s*/)[0]+result+s.match(/\s*$/)[0];
 }

 function mount(win){
  const doc=win.document,key='zencore.ui.language';if(!doc?.body)return;
  const aurora=doc.body.classList.contains('aurora-admin');
  const display=source=>aurora?auroraText(source,language):language==='en'?translate(source):source;
  let language='ms';try{language=win.localStorage.getItem(key)==='en'?'en':'ms';}catch(_){}
  const originals=new WeakMap(),attrs=new WeakMap();
  const skip='script,style,code,pre,textarea,[data-i18n-ignore],#welcomeName,#accountName,#accountEmail,#profileName,#userPill,#referrerName';
  const attrNames=['title','aria-label','placeholder'];
  function localizeText(n){if(!n.parentElement||n.parentElement.closest(skip))return;const previous=originals.get(n),value=n.nodeValue;const source=previous&&value===previous.output?previous.input:value;const output=display(source);originals.set(n,{input:source,output});if(value!==output)n.nodeValue=output;}
  function localizeAttrs(el){if(el.closest(skip))return;let memo=attrs.get(el);if(!memo){memo={};attrs.set(el,memo);}for(const name of attrNames){if(!el.hasAttribute(name))continue;const value=el.getAttribute(name),old=memo[name],source=old&&value===old.output?old.input:value,output=display(source);memo[name]={input:source,output};if(output!==value)el.setAttribute(name,output);}}
  function walk(n){if(n.nodeType===3){localizeText(n);return;}if(n.nodeType!==1)return;if(n.closest(skip))return;localizeAttrs(n);for(const child of n.childNodes)walk(child);}
  function apply(){doc.documentElement.lang=language;walk(doc.body);localizeText(doc.querySelector('title')?.firstChild||{parentElement:null});}
  // Do not mount duplicate controls in the embedded Auto Trade settings panel.
  let select=null;if(win.self===win.top){const wrap=doc.createElement('label');wrap.className='zc-language-switch';wrap.setAttribute('data-i18n-ignore','');wrap.setAttribute('aria-label','Language / Bahasa');const label=doc.createElement('span');label.textContent='Language / Bahasa';select=doc.createElement('select');select.setAttribute('aria-label','Language / Bahasa');for(const [value,name] of [['ms','Bahasa Melayu'],['en','English']]){const opt=doc.createElement('option');opt.value=value;opt.textContent=name;select.append(opt);}select.value=language;wrap.append(label,select);const target=(aurora?doc.querySelector('.cockpit-top .account-actions'):null)||doc.querySelector('.zc-workspace-nav')||doc.querySelector('.mg-sidebar');if(target)target.append(wrap);else{wrap.classList.add('zc-language-floating');doc.body.prepend(wrap);}
  select.addEventListener('change',()=>{language=select.value==='en'?'en':'ms';try{win.localStorage.setItem(key,language);}catch(_){}apply();});}
  apply();const observer=new win.MutationObserver(records=>{for(const r of records){if(r.type==='characterData')localizeText(r.target);else if(r.type==='attributes')localizeAttrs(r.target);else for(const n of r.addedNodes)walk(n);}});observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrNames});
  win.addEventListener('storage',e=>{if(e.key!==key)return;language=e.newValue==='en'?'en':'ms';if(select)select.value=language;apply();});
 }
 return {translate,auroraText,mount};
});

