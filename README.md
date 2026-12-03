# Voice Cloner & Text-to-Speech (Fish Audio)

A simple Node.js (Express) and vanilla HTML/CSS/JavaScript web application for **Voice Cloning**, **Multilingual Text-to-Speech**, and **Speech-to-Text** using **Fish Audio** (`docs.fish.audio`).

> **Why Fish Audio?**  
> Alibaba Cloud / QwenCloud signup does not support India (`+91`) phone verification. Fish Audio works from India with standard email/Google/GitHub sign-up, requires **no credit card**, and provides a `$0.00` developer tier (`s3-pro-free`) for voice cloning and TTS.

## Features

1. **Register Your Voice**
   - Upload a WAV, MP3, or M4A audio sample (max 10 MB) or record directly in the browser (encoded as 16-bit PCM WAV).
   - Preview the audio before submitting.
   - Calls `POST https://api.fish.audio/model` (`train_mode: fast`) to create a private cloned voice and saves the returned Voice ID locally in `data/voices.json`.
2. **Generate Speech**
   - Enter text manually or dictate via **Mic to Text** (`POST https://api.fish.audio/v1/asr` with `transcribe-1-pro`).
   - Select language: **English**, **Brazilian Portuguese (`pt-BR`)**, or **Latin American Spanish (`es-419`)**.
   - Calls `POST https://api.fish.audio/v1/tts` using the free `s3-pro-free` model.
   - Saves generated audio files in `generated-audio/`, plays them in the browser, and provides a download button (`MP3` or `WAV`).

## How to Get Your Free Fish Audio API Key

1. Go to **`https://fish.audio/`** and sign up with Google, GitHub, or email (no credit card or Singapore phone number required).
2. Open **`https://fish.audio/app/api-keys/`** (or **API Keys** in your dashboard).
3. Click **Create API Key** and copy your key.

## Setup & Run

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` from `.env.example` and add your Fish Audio API key:
   ```bash
   cp .env.example .env
   ```
   Edit `.env`:
   ```env
   PORT=3000
   FISH_AUDIO_API_KEY=your_fish_audio_api_key_here
   FISH_TTS_MODEL=s3-pro-free
   FISH_OUTPUT_FORMAT=mp3
   FISH_ASR_MODEL=transcribe-1-pro
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open `http://localhost:3000` in your browser.
