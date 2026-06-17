# Flow State - AI Study Planner & Assistant

Flow State is a client-side study assistant featuring dynamic schedule block priority, a weekly calendar view, a Pomodoro timer, gamification (levels/XP/streaks), and a proactive AI study coach console.

## How to Run Locally

Because this application uses modern ES Modules, opening the `index.html` file directly in your browser (`file://` protocol) will fail due to security (CORS) restrictions. You must run it using a local web server.

### Option 1: Using VS Code (Easiest)
1. Open this folder in **VS Code**.
2. Install the **Live Server** extension (by Ritwick Dey).
3. Click **Go Live** in the bottom right corner of VS Code.
4. Your browser will automatically open the app at `http://127.0.0.1:5500/index.html`.

### Option 2: Using Python (Built-in)
Open your terminal in this directory and run:
```bash
python -m http.server 8080
```
Then open your browser and navigate to `http://localhost:8080`.

### Option 3: Using Node.js (NPM)
Open your terminal in this directory and run:
```bash
npx serve
```
Then open your browser and navigate to `http://localhost:3000` (or the port specified in terminal).

---

## Features
- **Data Persistence:** All study logs, XP, and configurations are saved locally in your browser's `localStorage`.
- **Gemini AI Integration:** Paste your Gemini API Key in the settings panel to enable live, empathetic schedule reasoning.
- **Backup & Restore:** Use the System Backup panel to export your profile as a JSON file, or import backups to restore progress on other devices.
