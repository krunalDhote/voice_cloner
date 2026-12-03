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

const LANGUAGE_MAP = {
  en: { label: 'English' },
  'pt-BR': { label: 'Brazilian Portuguese (pt-BR)' },
  'es-419': { label: 'Latin American Spanish (es-419)' }
};

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.m4a']);
const ALLOWED_MIME_MAP = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4'
};

function getApiKey() {
  return (process.env.VOICE_API_KEY || process.env.FISH_AUDIO_API_KEY || '').trim();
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
    fileSize: 4 * 1024 * 1024 // 4 MB limit for serverless compatibility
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
      voices
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to load configuration: ${err.message}` });
  }
});

app.post('/api/voices/register', upload.single('audio'), async (req, res) => {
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

app.post('/api/tts/generate', async (req, res) => {
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(500).json({
        error: 'VOICE_API_KEY is not configured on the server.'
      });
    }

    const text = (req.body.text || '').trim();
    const voiceId = (req.body.voiceId || '').trim();
    const languageCode = (req.body.language || 'en').trim();

    if (!text) {
      return res.status(400).json({ error: 'Please enter text to synthesize.' });
    }
    if (!voiceId) {
      return res.status(400).json({ error: 'Please register or select a Voice ID first.' });
    }

    const langConfig = LANGUAGE_MAP[languageCode];
    if (!langConfig) {
      return res.status(400).json({ error: `Unsupported language selection: ${languageCode}` });
    }

    const apiResponse = await fetch(`${API_BASE_URL}/v1/tts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: TTS_MODEL
      },
      body: JSON.stringify({
        text,
        reference_id: voiceId,
        format: OUTPUT_FORMAT
      })
    });

    if (!apiResponse.ok) {
      const errData = await apiResponse.json().catch(() => ({}));
      const msg = errData.message || errData.detail || errData.error || `Speech generation error (${apiResponse.status})`;
      return res.status(apiResponse.status).json({ error: msg });
    }

    await fsp.mkdir(GENERATED_AUDIO_DIR, { recursive: true });
    const filename = `tts-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${OUTPUT_FORMAT}`;
    const localPath = path.join(GENERATED_AUDIO_DIR, filename);
    const buffer = Buffer.from(await apiResponse.arrayBuffer());
    await fsp.writeFile(localPath, buffer);

    const mimeType = OUTPUT_FORMAT === 'wav' ? 'audio/wav' : 'audio/mpeg';
    const audioDataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;

    res.json({
      audioUrl: IS_VERCEL ? audioDataUrl : `/generated-audio/${filename}`,
      downloadUrl: IS_VERCEL ? audioDataUrl : `/api/audio/${filename}/download`,
      filename,
      format: OUTPUT_FORMAT.toUpperCase(),
      languageLabel: langConfig.label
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

app.post('/api/asr/transcribe', upload.single('audio'), async (req, res) => {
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
      return res.status(400).json({ error: 'Audio file is too large. Maximum allowed size is 4 MB.' });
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
