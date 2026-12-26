# RSMM WAF Command Center (`10.10.114.65:3010`)

Dashboard & pusat kendali **Full WAF Command Center** untuk RSJ dr. H. Marzoeki Mahdi Bogor yang mengintegrasikan **SafeLine WAF (`10.10.10.52:9443`)** dan **Wazuh SIEM (`wazuh.indexer:9200`)** beserta penyimpanan histori persisten lokal (`/app/data`).

## Fitur Utama
- **Overview & Threat Map Terpadu**: Peta sebaran serangan real-time (SafeLine WAF + Wazuh SIEM), grafik tren trafik & serangan (`1h`, `24h`, `7d`, `30d`), kategori serangan (`m_xss`, `m_sqli`, dll.), negara sumber, ASN, endpoint terdampak, serta filter per-site SafeLine.
- **Attack Log Explorer & Export**: Pencarian record serangan tersimpan, inspeksi HTTP header/payload/JA4, serta export **CSV / JSON**.
- **Protected Sites & Mode Control**: Pengaturan mode `Protect` / `Observe` / `Offline`, monitor upstream health, ACL, dan masa berlaku sertifikat SSL.
- **Rules, IP Group & Semantic Engine**: Blokir/buka blokir IP 1-klik langsung ke SafeLine IP Group + Deny Policy, kelola custom policy, semantic modules, dan Skynet virtual patching.
- **Executive Report, Telegram/Webhook Alert & Audit Log**: Unduh laporan keamanan Markdown (IKASANDI BSSN), konfigurasi alert Telegram/Webhook, dan rekam jejak audit admin.

## Menjalankan Secara Lokal
```bash
cp .env.example .env
npm install
npm run dev
```

## CI/CD (`https://github.com/Krupuk1000/waf.git`)
Workflow `.github/workflows/deploy.yml` berjalan otomatis setiap push ke branch `main`:
1. Job `verify` (`ubuntu-latest`): menjalankan `npm ci`, `npm run typecheck`, dan `npm run build`.
2. Job `deploy-dev` (`self-hosted`): menyinkronkan kode ke `/home/sirs/waf` di `10.10.114.65`, membangun ulang container Docker port `3010`, dan memverifikasi `http://127.0.0.1:3010/api/health`.

### Registrasi GitHub Self-Hosted Runner di `10.10.114.65`
Jika runner untuk repo `Krupuk1000/waf` belum terdaftar di `10.10.114.65`:
```bash
mkdir -p /home/sirs/actions-runner-waf && cd /home/sirs/actions-runner-waf
curl -o actions-runner-linux-x64-2.337.0.tar.gz -L https://github.com/actions/runner/releases/download/v2.337.0/actions-runner-linux-x64-2.337.0.tar.gz
tar xzf ./actions-runner-linux-x64-2.337.0.tar.gz
./config.sh --url https://github.com/Krupuk1000/waf --token <TOKEN_DARI_GITHUB_SETTINGS> --name runner-waf-114-65 --unattended --replace
sudo ./svc.sh install sirs && sudo ./svc.sh start
```
