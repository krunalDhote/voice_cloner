(() => {
  const configBadge = document.getElementById('configBadge');
  const configWarning = document.getElementById('configWarning');
  const endpointInfo = document.getElementById('endpointInfo');

  const preferredNameInput = document.getElementById('preferredName');
  const audioUploadInput = document.getElementById('audioUpload');
  const recordVoiceBtn = document.getElementById('recordVoiceBtn');
  const recordTimer = document.getElementById('recordTimer');
  const previewContainer = document.getElementById('previewContainer');
  const voicePreview = document.getElementById('voicePreview');
  const registerBtn = document.getElementById('registerBtn');
  const registerStatus = document.getElementById('registerStatus');

  const voiceSelect = document.getElementById('voiceSelect');
  const ttsText = document.getElementById('ttsText');
  const asrRecordBtn = document.getElementById('asrRecordBtn');
  const asrStatus = document.getElementById('asrStatus');
  const languageSelect = document.getElementById('languageSelect');
  const generateBtn = document.getElementById('generateBtn');
  const generateStatus = document.getElementById('generateStatus');
  const outputContainer = document.getElementById('outputContainer');
  const outputAudio = document.getElementById('outputAudio');
  const downloadBtn = document.getElementById('downloadBtn');

  const STORAGE_KEY = 'voice_cloner_saved_voices';
  let selectedAudioBlob = null;
  let selectedAudioFilename = 'voice_sample.wav';
  let previewObjectUrl = null;

  function loadLocalVoices() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLocalVoices(voices) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(voices));
    } catch {
      // Ignore storage quota errors
    }
  }

  function mergeVoices(serverVoices, localVoices) {
    const map = new Map();
    [...(serverVoices || []), ...(localVoices || [])].forEach((v) => {
      if (v && v.voiceId && !map.has(v.voiceId)) {
        map.set(v.voiceId, v);
      }
    });
    return Array.from(map.values());
  }

  function setStatus(el, message, type = '') {
    el.textContent = message;
    el.className = `status ${type}`.trim();
  }

  function formatDuration(seconds) {
    const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
    const secs = String(seconds % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function populateVoices(voices, selectVoiceId = null) {
    voiceSelect.innerHTML = '';
    if (!voices || voices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '-- Register a voice first --';
      voiceSelect.appendChild(opt);
      return;
    }

    voices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.voiceId;
      opt.textContent = `${v.preferredName} (${v.voiceId})`;
      voiceSelect.appendChild(opt);
    });

    if (selectVoiceId) {
      voiceSelect.value = selectVoiceId;
    }
  }

  async function loadConfig() {
    try {
      const res = await fetch('/api/config');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load config');

      if (data.apiKeyConfigured) {
        configBadge.textContent = 'API Key Configured';
        configBadge.className = 'badge badge-ok';
        configWarning.classList.add('hidden');
      } else {
        configBadge.textContent = 'API Key Missing';
        configBadge.className = 'badge badge-warn';
        configWarning.classList.remove('hidden');
      }

      endpointInfo.textContent = `Server Ready | Output Format: ${data.outputFormat || 'MP3'}`;
      const merged = mergeVoices(data.voices, loadLocalVoices());
      saveLocalVoices(merged);
      populateVoices(merged);
    } catch (err) {
      configBadge.textContent = 'Server Error';
      configBadge.className = 'badge badge-warn';
      endpointInfo.textContent = err.message;
    }
  }

  function setPreviewAudio(blob, filename) {
    selectedAudioBlob = blob;
    selectedAudioFilename = filename;
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
    }
    previewObjectUrl = URL.createObjectURL(blob);
    voicePreview.src = previewObjectUrl;
    previewContainer.classList.remove('hidden');
    registerBtn.disabled = false;
  }

  audioUploadInput.addEventListener('change', () => {
    const file = audioUploadInput.files && audioUploadInput.files[0];
    if (!file) return;
    setPreviewAudio(file, file.name);
    setStatus(registerStatus, `Selected file: ${file.name}`);
  });

  // --- Client-side WAV recorder using Web Audio API ---
  // Produces standard 16-bit PCM WAV directly so QwenCloud accepts microphone recordings without ffmpeg.
  function createWavRecorder() {
    let audioContext = null;
    let mediaStream = null;
    let sourceNode = null;
    let processorNode = null;
    let chunks = [];
    let sampleRate = 16000;

    async function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioContext = new AudioCtx();
      sampleRate = audioContext.sampleRate;
      sourceNode = audioContext.createMediaStreamSource(mediaStream);
      processorNode = audioContext.createScriptProcessor(4096, 1, 1);
      chunks = [];

      processorNode.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
      };

      sourceNode.connect(processorNode);
      processorNode.connect(audioContext.destination);
    }

    function encodeWav(samples, rate) {
      const buffer = new ArrayBuffer(44 + samples.length * 2);
      const view = new DataView(buffer);

      const writeString = (offset, str) => {
        for (let i = 0; i < str.length; i++) {
          view.setUint8(offset + i, str.charCodeAt(i));
        }
      };

      writeString(0, 'RIFF');
      view.setUint32(4, 36 + samples.length * 2, true);
      writeString(8, 'WAVE');
      writeString(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); // PCM
      view.setUint16(22, 1, true); // Mono
      view.setUint32(24, rate, true);
      view.setUint32(28, rate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeString(36, 'data');
      view.setUint32(40, samples.length * 2, true);

      let offset = 44;
      for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }

      return new Blob([buffer], { type: 'audio/wav' });
    }

    async function stop() {
      if (processorNode) processorNode.disconnect();
      if (sourceNode) sourceNode.disconnect();
      if (mediaStream) {
        mediaStream.getTracks().forEach((t) => t.stop());
      }
      if (audioContext && audioContext.state !== 'closed') {
        await audioContext.close();
      }

      const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(totalLength);
      let pos = 0;
      for (const chunk of chunks) {
        merged.set(chunk, pos);
        pos += chunk.length;
      }

      return encodeWav(merged, sampleRate);
    }

    return { start, stop };
  }

  // Voice Registration Microphone
  let voiceRecorder = null;
  let isRecordingVoice = false;
  let timerInterval = null;
  let elapsedSec = 0;

  recordVoiceBtn.addEventListener('click', async () => {
    if (!isRecordingVoice) {
      try {
        voiceRecorder = createWavRecorder();
        await voiceRecorder.start();
        isRecordingVoice = true;
        elapsedSec = 0;
        recordTimer.textContent = '00:00';
        recordVoiceBtn.textContent = 'Stop Recording';
        recordVoiceBtn.classList.add('btn-recording');
        setStatus(registerStatus, 'Recording... speak clearly for 5–20 seconds.', 'loading');

        timerInterval = setInterval(() => {
          elapsedSec += 1;
          recordTimer.textContent = formatDuration(elapsedSec);
        }, 1000);
      } catch (err) {
        setStatus(registerStatus, err.message, 'error');
      }
    } else {
      clearInterval(timerInterval);
      isRecordingVoice = false;
      recordVoiceBtn.textContent = 'Start Recording';
      recordVoiceBtn.classList.remove('btn-recording');

      try {
        const wavBlob = await voiceRecorder.stop();
        audioUploadInput.value = '';
        setPreviewAudio(wavBlob, 'recorded_voice.wav');
        setStatus(registerStatus, `Recorded ${formatDuration(elapsedSec)} WAV sample. Ready to register.`);
      } catch (err) {
        setStatus(registerStatus, `Recording failed: ${err.message}`, 'error');
      }
    }
  });

  // Submit Voice Registration
  registerBtn.addEventListener('click', async () => {
    if (!selectedAudioBlob) {
      setStatus(registerStatus, 'Please upload or record a voice sample first.', 'error');
      return;
    }

    registerBtn.disabled = true;
    setStatus(registerStatus, 'Uploading audio and registering voice...', 'loading');

    try {
      const formData = new FormData();
      formData.append('audio', selectedAudioBlob, selectedAudioFilename);
      formData.append('preferredName', preferredNameInput.value.trim() || 'my_cloned_voice');

      const res = await fetch('/api/voices/register', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Voice registration failed.');
      }

      const merged = mergeVoices([data.voice, ...(data.voices || [])], loadLocalVoices());
      saveLocalVoices(merged);
      populateVoices(merged, data.voice.voiceId);
      setStatus(
        registerStatus,
        `Registered! Voice ID: ${data.voice.voiceId}`,
        'success'
      );
    } catch (err) {
      setStatus(registerStatus, err.message, 'error');
    } finally {
      registerBtn.disabled = false;
    }
  });

  // Speech-to-Text Microphone for TTS Text Input
  let asrRecorder = null;
  let isRecordingAsr = false;

  asrRecordBtn.addEventListener('click', async () => {
    if (!isRecordingAsr) {
      try {
        asrRecorder = createWavRecorder();
        await asrRecorder.start();
        isRecordingAsr = true;
        asrRecordBtn.textContent = 'Stop Mic';
        asrRecordBtn.classList.add('btn-recording');
        asrStatus.textContent = 'Listening... click Stop Mic when done.';
        asrStatus.className = 'mini-status';
      } catch (err) {
        asrStatus.textContent = err.message;
        asrStatus.className = 'mini-status error';
      }
    } else {
      isRecordingAsr = false;
      asrRecordBtn.textContent = 'Mic to Text';
      asrRecordBtn.classList.remove('btn-recording');
      asrStatus.textContent = 'Converting speech to text...';

      try {
        const wavBlob = await asrRecorder.stop();
        const formData = new FormData();
        formData.append('audio', wavBlob, 'speech_input.wav');

        const res = await fetch('/api/asr/transcribe', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || 'Transcription failed.');
        }

        ttsText.value = ttsText.value ? `${ttsText.value.trim()} ${data.text}` : data.text;
        asrStatus.textContent = 'Transcription added.';
      } catch (err) {
        asrStatus.textContent = err.message;
        asrStatus.className = 'mini-status error';
      }
    }
  });

  // Generate Speech
  generateBtn.addEventListener('click', async () => {
    const voiceId = voiceSelect.value;
    const text = ttsText.value.trim();
    const language = languageSelect.value;

    if (!voiceId) {
      setStatus(generateStatus, 'Please register or select a Voice ID first.', 'error');
      return;
    }
    if (!text) {
      setStatus(generateStatus, 'Please enter some text to speak.', 'error');
      return;
    }

    generateBtn.disabled = true;
    setStatus(generateStatus, 'Generating speech...', 'loading');

    try {
      const res = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voiceId, text, language })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Speech generation failed.');
      }

      outputAudio.src = data.audioUrl;
      downloadBtn.href = data.downloadUrl;
      downloadBtn.download = data.filename;
      downloadBtn.textContent = `Download ${data.format}`;
      outputContainer.classList.remove('hidden');

      setStatus(
        generateStatus,
        `Generated ${data.format} audio (${data.languageLabel}).`,
        'success'
      );
    } catch (err) {
      setStatus(generateStatus, err.message, 'error');
    } finally {
      generateBtn.disabled = false;
    }
  });

  loadConfig();
})();
