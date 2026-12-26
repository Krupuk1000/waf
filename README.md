# RSMM WAF Command Center (`10.10.114.65:3010`)

Dashboard & pusat kendali **Full WAF Command Center** untuk RSJ dr. H. Marzoeki Mahdi Bogor yang mengintegrasikan **SafeLine WAF (`10.10.10.52:9443`)** dan **Wazuh SIEM (`wazuh.indexer:9200`)** beserta penyimpanan histori persisten lokal (`/app/data`).

## Route Aplikasi (Next.js App Router)
- `/` & `/statistics` — **Statistik Lalu Lintas & Peta Ancaman**: KPI terpadu, peta serangan real-time, grafik tren, sistem operasi/browser klien, lalu lintas per situs, negara sumber, status kode, endpoint terdampak, dan umpan keamanan langsung.
- `/statistics/security` — **Postur Keamanan**: Matriks intersepsi pertahanan WAF, kategori serangan, jaringan ASN/ISP penyerang, dan sidik jari TLS JA4.
- `/events` — **Log Serangan & Sesi Insiden**: Pencarian & filter record serangan, sesi insiden terkelompok, inspeksi payload/header HTTP, tandai False Positive, blokir IP 1-klik, dan ekspor CSV/JSON.
- `/sites` — **Situs Terproteksi & SSL**: Kelola 8 situs (`Protect` / `Observe` / `Offline`), uji koneksi upstream, edit pengecualian path, dan inventaris sertifikat SSL/TLS.
- `/rules` — **Aturan, Grup IP & Rate Limit**: Manajemen Grup IP, blokir IP cepat, aturan kustom Allow/Deny, editor HTTP Flood ACL per situs, modul semantik global, dan aturan virtual patching Skynet.
- `/bot-defense` — **Bot, Challenge & Waiting Room**: Pengaturan Challenge/CAPTCHA, Waiting Room, Dynamic Chaos, serta log Challenge/ACL/Waiting Room.
- `/reports` — **Laporan Eksekutif, Alert & Audit**: Unduh laporan keamanan Markdown (IKASANDI BSSN), konfigurasi notifikasi Telegram/Webhook, dan log audit aktivitas admin.

## Struktur Folder Utama
```text
src/
├── app/
│   ├── (dashboard)/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── statistics/
│   │   │   ├── page.tsx
│   │   │   └── security/page.tsx
│   │   ├── events/page.tsx
│   │   ├── sites/page.tsx
│   │   ├── rules/page.tsx
│   │   ├── bot-defense/page.tsx
│   │   └── reports/page.tsx
│   └── api/
│       ├── auth/{login,logout,session}/route.ts
│       ├── health/route.ts
│       └── waf/{overview,events,records,export,sites,policies,bot-defense,reports,audit,settings}/
├── components/
│   ├── charts/{ThreatMap,TrendChart,StatusDonut}.tsx
│   ├── layout/AppShell.tsx
│   ├── modals/{EventDetailModal,LoginModal}.tsx
│   └── views/{StatisticsView,SecurityPostureView,EventsView,SitesView,RulesView,BotDefenseView,ReportsView}.tsx
├── context/WafContext.tsx
└── lib/
    ├── clients/safeline.ts
    ├── geo/countryCodes.ts
    ├── i18n/safelineTranslate.ts
    ├── aggregator.ts
    ├── auth.ts
    ├── store.ts
    ├── telegram.ts
    ├── types.ts
    └── wazuh.ts
```

## CI/CD (`https://github.com/Krupuk1000/waf.git`)
Workflow `.github/workflows/deploy.yml` berjalan otomatis setiap push ke branch `main`:
1. Job `verify` (`ubuntu-latest`): menjalankan `npm ci`, `npm run typecheck`, dan `npm run build`.
2. Job `deploy-dev` (`self-hosted`): menyinkronkan kode ke `/home/sirs/waf` di `10.10.114.65`, membangun ulang container Docker port `3010`, dan memverifikasi `http://127.0.0.1:3010/api/health`.
