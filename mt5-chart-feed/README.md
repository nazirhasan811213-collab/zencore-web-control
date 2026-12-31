# ZenCore Aurora · Carta MT5

Publisher membaca Bid dan candle aktif XAUUSD / BTCUSD pada TF1, TF3 dan TF5 daripada terminal MT5 yang sudah log masuk. ZenCore memaparkan `LIVE · MT5` jika tick segar. Carta kembali ke Pine apabila tiada tick segar. HEMA, WaveTrend dan pelan SOP menggunakan feed Pine.

## A. Server ZenCore

1. Deploy commit ciri carta MT5 ke servis ZenCore yang sedia ada.
2. Dalam environment servis, set `ZENCORE_CHART_QUOTE_TOKEN` kepada rahsia baharu sekurang-kurangnya 32 aksara. Gunakan nilai yang sama pada satu pemasangan publisher. Masukkan token melalui terminal atau pengurusan rahsia.
3. Pastikan aplikasi sudah boleh dibuka sebelum memasang publisher pada VPS.

## B. Pasang pada Windows VPS

1. Gunakan user Windows yang sama dengan terminal MT5. Buka MT5 dan pastikan akaun broker sudah log masuk. Pasang Python x64 3.11–3.14 dengan Python Launcher.
2. Ekstrak semua fail ZIP. Buka `ZenCore_Chart_Setup.cmd` dan pilih **1 Pasang / kemas kini**.
3. Masukkan URL ZenCore, token, dan laluan `terminal64.exe` jika VPS ada lebih daripada satu terminal. Masukkan nama simbol tepat dalam Market Watch jika broker menggunakan akhiran seperti `XAUUSD.m`.
4. Pilih mula automatik jika diperlukan. Publisher akan bermula apabila user Windows ini log masuk. Pastikan terminal MT5 tersedia untuk sesi itu.
5. Tunggu tick baharu, kemudian buka semula setup dan pilih **4 Semak**. Periksa `TICK SEGAR` untuk setiap pair. Pada dashboard, semak label `LIVE · MT5`. Pada Status Sistem, semak kad `MT5 chart feed` bagi XAUUSD dan BTCUSD.

Setup menyediakan Python virtual environment dan memasang modul MetaTrader5. Token disimpan dengan Windows DPAPI untuk user semasa. Fail aplikasi berada di `%LOCALAPPDATA%\ZenCore\ChartFeed`. Log ditulis ke `publisher.log` dalam folder tersebut.

## C. Semakan dan pemulihan

| Paparan | Semakan |
| --- | --- |
| HTTP 404 | Sahkan commit sudah live dan `ZENCORE_CHART_QUOTE_TOKEN` dikonfigurasi pada servis. |
| HTTP 401 atau 403 | Pastikan URL menghala ke servis ZenCore dan token sepadan. |
| Publisher berjalan, MENUNGGU TICK | Semak Market Watch, pemetaan simbol, waktu pasaran, sambungan broker dan masa VPS. |
| Carta kekal pada Pine | Semak label di Status Sistem, pair dan timeframe. Carta menggunakan Pine apabila tiada tick MT5 segar. |

Buka `ZenCore_Chart_Setup.cmd` untuk mula, berhenti dan semak. Tindakan **Berhenti** kekal sehingga anda pilih **Mula**. Untuk menamatkan mula automatik, jalankan pemasangan semula dan pilih **Tidak**. Publisher menggunakan akses market data terminal. Eksekusi trading kekal pada konfigurasi ZenCore yang sedia ada.
