# CrownChess (Expo SDK 58 + Stockfish 16 + Ollama AI + Firebase)

Complete free Chess.com alternative with an adaptive **200–3000 Elo** Bot, online Bullet/Blitz/Rapid matchmaking, **Wooden Glass / Pure Wooden / Classic** pieces, **2D ↔ 3D perspective switch**, **toggleable Evaluation Bar**, **Voice Chat Request (WebRTC)**, **hit/capture/brilliant animations & sound effects**, and **Stockfish + Ollama (`qwen2.5:1.5b`)** match analysis.

---

## Quick Start

### 1. Start the Companion AI & Matchmaking Server
```powershell
cd "d:\Programming\My Apps\Chess\server"
npm start
```
- Runs on port `4000` and prints your LAN IP (e.g. `http://192.168.1.4:4000`).
- Make sure **Ollama** is open on your PC if you want natural-language LLM move explanations (`qwen2.5:1.5b`). If Ollama is closed, Stockfish 16 + tactical motif explanations still work automatically.

### 2. Start the Expo SDK 58 App (Expo Go)
```powershell
cd "d:\Programming\My Apps\Chess\mobile"
npx expo start
```
- Scan the QR code with **Expo Go** on Android or iPhone (same Wi-Fi network as your PC).

### 3. Google Sign-In in Expo Go (Important)
- Your Firebase Web Config (`chess-6f6eb`) and Google Web Client ID are configured in `mobile/src/config/firebase.ts`.
- If Google OAuth asks for an authorized redirect URI when tapping **Continue with Google**, check the `Expo Redirect URI` printed on the Login error card (or use **Quick Play as Guest** anytime for instant offline/local play) and add that URI under **Google Cloud Console → APIs & Services → Credentials → Web client → Authorized redirect URIs**.
