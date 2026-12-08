# Voice Studio — Voice Cloner & Text-to-Speech

A Node.js (Express) and vanilla HTML/CSS/JavaScript web application for voice cloning, expressive speech synthesis, and speech-to-text.

## Features

- **Register Your Voice:** Upload a WAV, MP3, or M4A file or record directly in the browser, preview the sample, and register a Voice ID.
- **Emotion & Delivery Controls:** Choose emotions (`Normal`, `Confident`, `Happy`, `Sad`, `Calm`, `Excited`, `Angry`, `Whisper`), adjust speaking **Speed** (`0.5x`–`2.0x`) and **Volume** (`-10 dB` to `+10 dB`), and select **MP3** or **WAV** output.
- **Speech-to-Text Input:** Dictate directly with **Mic to Text** or upload an audio file with **Audio to Text**.
- **Playback, Download & History:** Play generated clips in the browser, download them, and compare recent clips.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Set `VOICE_API_KEY` in `.env`.

3. Start the server:
   ```bash
   npm start
   ```

4. Open `http://localhost:3000` in your browser.

## Deploy on Vercel

1. Push this repository to GitHub (or deploy directly with `vercel`).
2. In your Vercel project **Settings → Environment Variables**, add:
   - `VOICE_API_KEY` = your API key
   - (Optional) `VOICE_OUTPUT_FORMAT` = `mp3` or `wav`
3. Deploy — `vercel.json` routes all requests to `server.js`.
