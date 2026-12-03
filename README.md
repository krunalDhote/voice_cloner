# Voice Cloner & Text-to-Speech

A simple Node.js (Express) and vanilla HTML/CSS/JavaScript web application for voice cloning, multilingual text-to-speech, and speech-to-text.

## Features

- **Register Your Voice:** Upload a WAV, MP3, or M4A file or record directly in the browser, preview the audio, and register a Voice ID.
- **Generate Speech:** Enter text or use **Mic to Text**, choose a language (English, Brazilian Portuguese `pt-BR`, or Latin American Spanish `es-419`), play the generated audio, and download it.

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

1. Push this repository to GitHub (or deploy directly with the Vercel CLI: `vercel`).
2. In your Vercel project settings, add the environment variable:
   - `VOICE_API_KEY` = your API key
   - (Optional) `VOICE_OUTPUT_FORMAT` = `mp3` or `wav`
3. Deploy — `vercel.json` routes all requests to `server.js`.
