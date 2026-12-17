# ULTRON — Local Jarvis-Style Floating AI Assistant (Windows)

ULTRON adalah asisten AI lokal yang melayang di layar (*always-on-top floating orb & HUD*) untuk Windows, ditenagai oleh **Ollama** (100% lokal di PC kamu).

## Fitur Utama
- **Floating Orb & HUD Transparan**: Bisa digeser ke mana saja di layar, tekan `Alt + U` untuk buka/tutup cepat.
- **Voice Command & TTS**: Bicara pakai mikrofon (Bahasa Indonesia / Inggris) dan ULTRON menjawab dengan suara.
- **Kontrol Penuh PC Windows**: Buka aplikasi, jalankan perintah PowerShell, baca/isi clipboard, cek CPU/RAM/jendela aktif.
- **Putar Musik & Kontrol Media**: Putar lagu di YouTube/Spotify, play/pause, next/prev, volume up/down/mute.
- **Screen Awareness (Baca Layar)**: Tangkap layar saat ini dan analisis isi pencarian, error, atau halaman browser menggunakan model Vision lokal Ollama.

## Cara Menjalankan di Windows

### 1. Siapkan Ollama (Otak AI Lokal)
1. Download dan install [Ollama untuk Windows](https://ollama.com).
2. Buka Command Prompt / PowerShell, lalu unduh model AI yang mendukung *tool calling* dan *vision*:
   ```powershell
   ollama pull qwen2.5:7b
   ollama pull llama3.2-vision
   ```
3. Pastikan Ollama berjalan (`ollama serve` atau lewat ikon Ollama di system tray).

### 2. Jalankan ULTRON
```powershell
npm install
npm run dev
```

### 3. Build menjadi File `.exe` Windows (Opsional)
```powershell
npm run build:win
```
Hasil installer & portable `.exe` akan muncul di folder `release/`.
