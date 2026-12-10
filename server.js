require('dotenv').config();

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);

const BASE_WRITABLE_DIR = IS_VERCEL ? os.tmpdir() : __dirname;
const DATA_DIR = path.join(BASE_WRITABLE_DIR, 'data');
const VOICES_FILE = path.join(DATA_DIR, 'voices.json');
const TMP_UPLOADS_DIR = path.join(BASE_WRITABLE_DIR, 'tmp-uploads');
const GENERATED_AUDIO_DIR = path.join(BASE_WRITABLE_DIR, 'generated-audio');

const API_BASE_URL = 'https://api.fish.audio';
const TTS_MODEL = (process.env.VOICE_TTS_MODEL || 's3-pro-free').trim();
const ASR_MODEL = (process.env.VOICE_ASR_MODEL || 'transcribe-1-pro').trim();
const OUTPUT_FORMAT = ((process.env.VOICE_OUTPUT_FORMAT || 'mp3').trim().toLowerCase() === 'wav') ? 'wav' : 'mp3';
const ACCESS_PIN = (process.env.ACCESS_PIN || '999999').trim();

const ALLOWED_EMOTIONS = new Set([
  'normal',
  'confident',
  'happy',
  'sad',
  'calm',
  'excited',
  'angry',
  'whispering'
]);

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.m4a']);
const ALLOWED_MIME_MAP = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4'
};

function getApiKey() {
  return (process.env.VOICE_API_KEY || process.env.FISH_AUDIO_API_KEY || '').trim();
}

function isValidAccessPin(candidate) {
  const provided = String(candidate || '').trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(ACCESS_PIN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function requireAccessPin(req, res, next) {
  const pin = req.headers['x-access-pin'];
  if (!isValidAccessPin(pin)) {
    return res.status(401).json({
      error: 'Locked: valid 6-digit access code required.',
      code: 'PIN_REQUIRED'
    });
  }
  next();
}

async function ensureDirectories() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(TMP_UPLOADS_DIR, { recursive: true });
  await fsp.mkdir(GENERATED_AUDIO_DIR, { recursive: true });
}

async function readVoices() {
  try {
    const raw = await fsp.readFile(VOICES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

async function writeVoices(voices) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.writeFile(VOICES_FILE, JSON.stringify(voices, null, 2), 'utf8');
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fsp.unlink(filePath);
  } catch {
    // Ignore cleanup errors for missing temp files
  }
}

function resolveAudioMime(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
    return ALLOWED_MIME_MAP[ext];
  }
  const mime = (file.mimetype || '').toLowerCase();
  if (mime === 'audio/wav' || mime === 'audio/x-wav' || mime === 'audio/wave') return 'audio/wav';
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') return 'audio/mpeg';
  if (mime === 'audio/mp4' || mime === 'audio/x-m4a' || mime === 'audio/m4a') return 'audio/mp4';
  return null;
}

const MAX_UPLOAD_MB = IS_VERCEL ? 4 : 25;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const upload = multer({
  storage: multer.diskStorage({
    destination: async (req, file, cb) => {
      try {
        await fsp.mkdir(TMP_UPLOADS_DIR, { recursive: true });
        cb(null, TMP_UPLOADS_DIR);
      } catch (err) {
        cb(err);
      }
    }
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES
  }
});

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/generated-audio', express.static(GENERATED_AUDIO_DIR));

app.get('/api/config', async (req, res) => {
  try {
    const voices = await readVoices();
    res.json({
      apiKeyConfigured: Boolean(getApiKey()),
      outputFormat: OUTPUT_FORMAT.toUpperCase(),
      maxUploadMb: MAX_UPLOAD_MB,
      pinRequired: true,
      voices
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to load configuration: ${err.message}` });
  }
});

app.post('/api/auth/verify', (req, res) => {
  const pin = (req.body?.pin || '').trim();
  if (!/^\d{6}$/.test(pin)) {
    return res.status(400).json({ error: 'Please enter a valid 6-digit numeric code.' });
  }
  if (!isValidAccessPin(pin)) {
    return res.status(401).json({ error: 'Incorrect 6-digit access code.' });
  }
  res.json({ unlocked: true });
});

app.post('/api/voices/register', requireAccessPin, upload.single('audio'), async (req, res) => {
  const tempPath = req.file ? req.file.path : null;
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(500).json({
        error: 'VOICE_API_KEY is not configured on the server.'
      });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Please upload or record an audio file.' });
    }

    if (req.file.size === 0) {
      return res.status(400).json({ error: 'Uploaded audio file is empty.' });
    }

    const mimeType = resolveAudioMime(req.file);
    if (!mimeType) {
      return res.status(400).json({
        error: 'Invalid audio format. Please provide a WAV, MP3, or M4A file.'
      });
    }

    const rawName = (req.body.preferredName || 'my_cloned_voice').trim();
    const preferredName = rawName.replace(/[^a-zA-Z0-9 _-]/g, '_').slice(0, 48) || 'my_cloned_voice';

    const audioBuffer = await fsp.readFile(tempPath);
    const form = new FormData();
    form.append('title', preferredName);
    form.append('type', 'tts');
    form.append('train_mode', 'fast');
    form.append('visibility', 'private');
    form.append(
      'voices',
      new Blob([audioBuffer], { type: mimeType }),
      req.file.originalname || 'voice_sample.wav'
    );

    const apiResponse = await fetch(`${API_BASE_URL}/model`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`
      },
      body: form
    });

    const data = await apiResponse.json().catch(() => ({}));
    if (!apiResponse.ok) {
      const msg = data.message || data.detail || data.error || `Voice registration error (${apiResponse.status})`;
      return res.status(apiResponse.status).json({ error: msg });
    }

    const voiceId = data._id || data.id;
    if (!voiceId) {
      return res.status(502).json({
        error: 'Voice service did not return a voice ID.'
      });
    }

    const voices = await readVoices();
    const entry = {
      voiceId,
      preferredName,
      createdAt: new Date().toISOString()
    };
    voices.unshift(entry);
    await writeVoices(voices);

    res.json({
      message: 'Voice registered successfully.',
      voice: entry,
      voices
    });
  } catch (err) {
    res.status(500).json({ error: `Voice registration failed: ${err.message}` });
  } finally {
    await safeUnlink(tempPath);
  }
});

app.delete('/api/voices/:voiceId', requireAccessPin, async (req, res) => {
  try {
    const targetId = (req.params.voiceId || '').trim();
    if (!targetId) {
      return res.status(400).json({ error: 'Voice ID is required.' });
    }
    const voices = await readVoices();
    const filtered = voices.filter((v) => v.voiceId !== targetId);
    await writeVoices(filtered);
    res.json({ voices: filtered });
  } catch (err) {
    res.status(500).json({ error: `Failed to remove voice: ${err.message}` });
  }
});

app.post('/api/tts/generate', requireAccessPin, async (req, res) => {
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(500).json({
        error: 'VOICE_API_KEY is not configured on the server.'
      });
    }

    const text = (req.body.text || '').trim();
    const voiceId = (req.body.voiceId || '').trim();
    const emotion = (req.body.emotion || 'normal').trim().toLowerCase();
    const stylePrompt = (req.body.stylePrompt || '').trim().replace(/[\[\]]/g, '').slice(0, 160);
    const requestedFormat = (req.body.format || OUTPUT_FORMAT).trim().toLowerCase();
    const format = requestedFormat === 'wav' ? 'wav' : 'mp3';

    const rawSpeed = Number(req.body.speed);
    const speed = Number.isFinite(rawSpeed) ? Math.min(2.0, Math.max(0.5, rawSpeed)) : 1.0;

    const rawVolume = Number(req.body.volume);
    const volume = Number.isFinite(rawVolume) ? Math.min(20, Math.max(-20, rawVolume)) : 0;

    if (!text) {
      return res.status(400).json({ error: 'Please enter text to synthesize.' });
    }
    if (!voiceId) {
      return res.status(400).json({ error: 'Please register or select a Voice ID first.' });
    }
    if (!ALLOWED_EMOTIONS.has(emotion)) {
      return res.status(400).json({ error: `Unsupported emotion selection: ${emotion}` });
    }

    const controlParts = [];
    if (emotion !== 'normal' && !text.startsWith('[')) {
      controlParts.push(emotion);
    }
    if (stylePrompt) {
      controlParts.push(stylePrompt);
    }

    const finalText = controlParts.length > 0
      ? `[${controlParts.join(', ')}] ${text}`
      : text;

    const apiResponse = await fetch(`${API_BASE_URL}/v1/tts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: TTS_MODEL
      },
      body: JSON.stringify({
        text: finalText,
        reference_id: voiceId,
        format,
        prosody: {
          speed,
          volume
        }
      })
    });

    if (!apiResponse.ok) {
      const errData = await apiResponse.json().catch(() => ({}));
      const msg = errData.message || errData.detail || errData.error || `Speech generation error (${apiResponse.status})`;
      return res.status(apiResponse.status).json({ error: msg });
    }

    await fsp.mkdir(GENERATED_AUDIO_DIR, { recursive: true });
    const filename = `tts-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${format}`;
    const localPath = path.join(GENERATED_AUDIO_DIR, filename);
    const buffer = Buffer.from(await apiResponse.arrayBuffer());
    await fsp.writeFile(localPath, buffer);

    const mimeType = format === 'wav' ? 'audio/wav' : 'audio/mpeg';
    const audioDataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;

    res.json({
      audioUrl: IS_VERCEL ? audioDataUrl : `/generated-audio/${filename}`,
      downloadUrl: IS_VERCEL ? audioDataUrl : `/api/audio/${filename}/download`,
      filename,
      format: format.toUpperCase(),
      emotion,
      speed,
      volume
    });
  } catch (err) {
    res.status(500).json({ error: `Speech generation failed: ${err.message}` });
  }
});

app.get('/api/audio/:filename/download', async (req, res) => {
  const safeName = path.basename(req.params.filename || '');
  const filePath = path.join(GENERATED_AUDIO_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Generated audio file not found.' });
  }
  res.download(filePath, safeName);
});

app.post('/api/asr/transcribe', requireAccessPin, upload.single('audio'), async (req, res) => {
  const tempPath = req.file ? req.file.path : null;
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(500).json({
        error: 'VOICE_API_KEY is not configured on the server.'
      });
    }

    if (!req.file || req.file.size === 0) {
      return res.status(400).json({ error: 'No audio recorded for transcription.' });
    }

    const mimeType = resolveAudioMime(req.file);
    if (!mimeType) {
      return res.status(400).json({ error: 'Unsupported audio format. Expected WAV, MP3, or M4A.' });
    }

    const audioBuffer = await fsp.readFile(tempPath);
    const form = new FormData();
    form.append(
      'audio',
      new Blob([audioBuffer], { type: mimeType }),
      req.file.originalname || 'speech_input.wav'
    );

    const apiResponse = await fetch(`${API_BASE_URL}/v1/asr`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        model: ASR_MODEL
      },
      body: form
    });

    const data = await apiResponse.json().catch(() => ({}));
    if (!apiResponse.ok) {
      const msg = data.message || data.detail || data.error || `Speech-to-text error (${apiResponse.status})`;
      return res.status(apiResponse.status).json({ error: msg });
    }

    const transcript = (data.text || '').trim();
    if (!transcript) {
      return res.status(502).json({ error: 'No speech text returned.' });
    }

    res.json({ text: transcript });
  } catch (err) {
    res.status(500).json({ error: `Speech-to-text failed: ${err.message}` });
  } finally {
    await safeUnlink(tempPath);
  }
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: `Audio file exceeds the ${MAX_UPLOAD_MB} MB limit.` });
    }
    return res.status(400).json({ error: err.message });
  }
  next(err);
});

if (require.main === module) {
  ensureDirectories()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Voice Cloner running at http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize server directories:', err);
      process.exit(1);
    });
}

module.exports = app;
