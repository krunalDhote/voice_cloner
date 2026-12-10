(() => {
  const configWarning = document.getElementById('configWarning');
  const endpointInfo = document.getElementById('endpointInfo');

  const preferredNameInput = document.getElementById('preferredName');
  const registerHint = document.getElementById('registerHint');
  const audioUploadInput = document.getElementById('audioUpload');
  const uploadFileName = document.getElementById('uploadFileName');
  const recordVoiceBtn = document.getElementById('recordVoiceBtn');
  const recordVoiceLabel = document.getElementById('recordVoiceLabel');
  const recordTimer = document.getElementById('recordTimer');
  const previewContainer = document.getElementById('previewContainer');
  const voicePreview = document.getElementById('voicePreview');
  const registerBtn = document.getElementById('registerBtn');
  const registerStatus = document.getElementById('registerStatus');
  const registeredVoicesList = document.getElementById('registeredVoicesList');
  const voicesCountBadge = document.getElementById('voicesCountBadge');

  const voiceSelect = document.getElementById('voiceSelect');
  const deleteVoiceBtn = document.getElementById('deleteVoiceBtn');
  const ttsText = document.getElementById('ttsText');
  const charCount = document.getElementById('charCount');
  const asrRecordBtn = document.getElementById('asrRecordBtn');
  const asrUploadBtn = document.getElementById('asrUploadBtn');
  const asrFileInput = document.getElementById('asrFileInput');
  const asrStatus = document.getElementById('asrStatus');

  const emotionGroup = document.getElementById('emotionGroup');
  const stylePromptInput = document.getElementById('stylePrompt');
  const targetMinutesInput = document.getElementById('targetMinutes');
  const targetSecondsInput = document.getElementById('targetSeconds');
  const fitDurationBtn = document.getElementById('fitDurationBtn');
  const estimatedDurationBadge = document.getElementById('estimatedDurationBadge');
  const durationHint = document.getElementById('durationHint');
  const speedRange = document.getElementById('speedRange');
  const speedValue = document.getElementById('speedValue');
  const volumeRange = document.getElementById('volumeRange');
  const volumeValue = document.getElementById('volumeValue');
  const formatSelect = document.getElementById('formatSelect');

  const generateBtn = document.getElementById('generateBtn');
  const generateLockIcon = document.getElementById('generateLockIcon');
  const generateLoader = document.getElementById('generateLoader');
  const generateBtnText = document.getElementById('generateBtnText');
  const generateStatus = document.getElementById('generateStatus');

  const lockToggleBtn = document.getElementById('lockToggleBtn');
  const lockPillText = document.getElementById('lockPillText');
  const pinModal = document.getElementById('pinModal');
  const pinForm = document.getElementById('pinForm');
  const pinInput = document.getElementById('pinInput');
  const pinError = document.getElementById('pinError');
  const pinCancelBtn = document.getElementById('pinCancelBtn');
  const pinSubmitBtn = document.getElementById('pinSubmitBtn');
  const outputContainer = document.getElementById('outputContainer');
  const outputAudio = document.getElementById('outputAudio');
  const downloadBtn = document.getElementById('downloadBtn');

  const historySection = document.getElementById('historySection');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');

  const STORAGE_KEY = 'voice_cloner_saved_voices';
  const PIN_STORAGE_KEY = 'voice_studio_access_pin';
  let maxUploadMb = 25;
  let accessPin = sessionStorage.getItem(PIN_STORAGE_KEY) || '';
  let pendingUnlockAction = null;
  let selectedAudioBlob = null;
  let selectedAudioFilename = 'voice_sample.wav';
  let previewObjectUrl = null;
  let selectedEmotion = 'normal';
  const clipHistory = [];

  function updateLockUI() {
    const unlocked = /^\d{6}$/.test(accessPin);
    if (unlocked) {
      generateLockIcon.classList.add('hidden');
      lockToggleBtn.classList.add('unlocked');
      lockPillText.textContent = 'Unlocked';
    } else {
      generateLockIcon.classList.remove('hidden');
      lockToggleBtn.classList.remove('unlocked');
      lockPillText.textContent = 'Locked';
    }
  }

  function openPinModal(onUnlocked = null) {
    pendingUnlockAction = onUnlocked;
    pinInput.value = '';
    pinError.textContent = '';
    pinModal.classList.remove('hidden');
    setTimeout(() => pinInput.focus(), 50);
  }

  function closePinModal() {
    pinModal.classList.add('hidden');
    pendingUnlockAction = null;
  }

  function ensureUnlocked(action) {
    if (/^\d{6}$/.test(accessPin)) {
      return true;
    }
    openPinModal(action);
    return false;
  }

  function clearAccessPin() {
    accessPin = '';
    sessionStorage.removeItem(PIN_STORAGE_KEY);
    updateLockUI();
  }

  lockToggleBtn.addEventListener('click', () => {
    if (/^\d{6}$/.test(accessPin)) {
      clearAccessPin();
    } else {
      openPinModal();
    }
  });

  pinCancelBtn.addEventListener('click', closePinModal);

  pinModal.addEventListener('click', (event) => {
    if (event.target === pinModal) {
      closePinModal();
    }
  });

  pinInput.addEventListener('input', () => {
    pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 6);
    if (pinError.textContent) pinError.textContent = '';
  });

  pinForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const candidate = pinInput.value.trim();
    if (!/^\d{6}$/.test(candidate)) {
      pinError.textContent = 'Please enter a 6-digit numeric code.';
      return;
    }

    pinSubmitBtn.disabled = true;
    pinError.textContent = '';
    try {
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: candidate })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid 6-digit code.');
      }

      accessPin = candidate;
      sessionStorage.setItem(PIN_STORAGE_KEY, accessPin);
      updateLockUI();

      const nextAction = pendingUnlockAction;
      closePinModal();
      if (typeof nextAction === 'function') {
        nextAction();
      }
    } catch (err) {
      pinError.textContent = err.message;
    } finally {
      pinSubmitBtn.disabled = false;
    }
  });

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

  function renderLeftVoicesList(voices) {
    voicesCountBadge.textContent = String((voices || []).length);
    registeredVoicesList.innerHTML = '';

    if (!voices || voices.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-voices';
      empty.textContent = 'No voices registered yet.';
      registeredVoicesList.appendChild(empty);
      return;
    }

    const activeVoiceId = voiceSelect.value;
    voices.forEach((v) => {
      const row = document.createElement('div');
      row.className = `voice-row${v.voiceId === activeVoiceId ? ' selected' : ''}`;

      const info = document.createElement('div');
      info.className = 'voice-info';

      const name = document.createElement('span');
      name.className = 'voice-name';
      name.textContent = v.preferredName || 'Cloned Voice';

      const id = document.createElement('span');
      id.className = 'voice-id';
      id.textContent = `${v.voiceId.slice(0, 12)}...`;

      info.appendChild(name);
      info.appendChild(id);

      const actions = document.createElement('div');
      actions.className = 'voice-actions';

      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'btn btn-small btn-secondary';
      useBtn.textContent = v.voiceId === activeVoiceId ? 'Active' : 'Use';
      useBtn.addEventListener('click', () => {
        voiceSelect.value = v.voiceId;
        deleteVoiceBtn.disabled = false;
        renderLeftVoicesList(loadLocalVoices());
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-small btn-secondary';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', () => removeVoiceById(v.voiceId));

      actions.appendChild(useBtn);
      actions.appendChild(delBtn);
      row.appendChild(info);
      row.appendChild(actions);
      registeredVoicesList.appendChild(row);
    });
  }

  async function removeVoiceById(voiceId) {
    if (!voiceId) return;
    if (!ensureUnlocked(() => removeVoiceById(voiceId))) return;
    try {
      await fetch(`/api/voices/${encodeURIComponent(voiceId)}`, {
        method: 'DELETE',
        headers: { 'x-access-pin': accessPin }
      });
    } catch {
      // Proceed with local removal even if serverless instance is stateless
    }
    const updated = loadLocalVoices().filter((v) => v.voiceId !== voiceId);
    saveLocalVoices(updated);
    populateVoices(updated);
  }

  function populateVoices(voices, selectVoiceId = null) {
    voiceSelect.innerHTML = '';
    if (!voices || voices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '-- Register a voice first --';
      voiceSelect.appendChild(opt);
      deleteVoiceBtn.disabled = true;
      renderLeftVoicesList([]);
      return;
    }

    voices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.voiceId;
      opt.textContent = `${v.preferredName} (${v.voiceId.slice(0, 8)}...)`;
      voiceSelect.appendChild(opt);
    });

    if (selectVoiceId) {
      voiceSelect.value = selectVoiceId;
    }
    deleteVoiceBtn.disabled = !voiceSelect.value;
    renderLeftVoicesList(voices);
  }

  async function loadConfig() {
    try {
      const res = await fetch('/api/config');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load configuration');

      if (data.apiKeyConfigured) {
        configWarning.classList.add('hidden');
      } else {
        configWarning.classList.remove('hidden');
      }

      if (data.outputFormat) {
        formatSelect.value = data.outputFormat.toLowerCase();
      }

      if (data.maxUploadMb) {
        maxUploadMb = Number(data.maxUploadMb);
        registerHint.textContent = `Upload or record 5–20 seconds of clear speech (WAV, MP3, or M4A, max ${maxUploadMb} MB).`;
      }

      endpointInfo.textContent = 'Voice Studio © 2027';
      const merged = mergeVoices(data.voices, loadLocalVoices());
      saveLocalVoices(merged);
      populateVoices(merged);
    } catch (err) {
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

  function validateAudioFile(file) {
    if (!file || file.size === 0) {
      return 'Selected audio file is empty.';
    }
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const validExts = ['wav', 'mp3', 'm4a'];
    const validMimes = ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a'];
    if (!validExts.includes(ext) && !validMimes.includes((file.type || '').toLowerCase())) {
      return 'Unsupported audio format. Please choose a WAV, MP3, or M4A file.';
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      return `Audio file exceeds the ${maxUploadMb} MB limit.`;
    }
    return null;
  }

  audioUploadInput.addEventListener('change', () => {
    const file = audioUploadInput.files && audioUploadInput.files[0];
    if (!file) return;
    const errMsg = validateAudioFile(file);
    if (errMsg) {
      audioUploadInput.value = '';
      uploadFileName.textContent = 'Choose WAV, MP3, or M4A file';
      selectedAudioBlob = null;
      previewContainer.classList.add('hidden');
      registerBtn.disabled = true;
      setStatus(registerStatus, errMsg, 'error');
      return;
    }
    uploadFileName.textContent = file.name;
    setPreviewAudio(file, file.name);
    setStatus(registerStatus, `Selected file: ${file.name}`);
  });

  // --- Client-side 16-bit PCM WAV recorder ---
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
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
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
        recordVoiceLabel.textContent = 'Stop Recording';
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
      recordVoiceLabel.textContent = 'Start Recording';
      recordVoiceBtn.classList.remove('btn-recording');

      try {
        const wavBlob = await voiceRecorder.stop();
        audioUploadInput.value = '';
        uploadFileName.textContent = 'Choose WAV, MP3, or M4A file';
        setPreviewAudio(wavBlob, 'recorded_voice.wav');
        setStatus(registerStatus, `Recorded ${formatDuration(elapsedSec)} sample. Ready to register.`);
      } catch (err) {
        setStatus(registerStatus, `Recording failed: ${err.message}`, 'error');
      }
    }
  });

  // Submit Voice Registration
  async function registerVoice() {
    if (!selectedAudioBlob) {
      setStatus(registerStatus, 'Please upload or record a voice sample first.', 'error');
      return;
    }
    if (!ensureUnlocked(registerVoice)) return;

    registerBtn.disabled = true;
    setStatus(registerStatus, 'Uploading audio and registering voice...', 'loading');

    try {
      const formData = new FormData();
      formData.append('audio', selectedAudioBlob, selectedAudioFilename);
      formData.append('preferredName', preferredNameInput.value.trim() || 'my_cloned_voice');

      const res = await fetch('/api/voices/register', {
        method: 'POST',
        headers: { 'x-access-pin': accessPin },
        body: formData
      });
      const data = await res.json();

      if (res.status === 401 && data.code === 'PIN_REQUIRED') {
        clearAccessPin();
        openPinModal(registerVoice);
        throw new Error(data.error);
      }

      if (!res.ok) {
        throw new Error(data.error || 'Voice registration failed.');
      }

      const merged = mergeVoices([data.voice, ...(data.voices || [])], loadLocalVoices());
      saveLocalVoices(merged);
      populateVoices(merged, data.voice.voiceId);
      setStatus(registerStatus, `Voice registered! ID: ${data.voice.voiceId}`, 'success');
    } catch (err) {
      setStatus(registerStatus, err.message, 'error');
    } finally {
      registerBtn.disabled = false;
    }
  }

  registerBtn.addEventListener('click', registerVoice);

  // Delete saved voice
  voiceSelect.addEventListener('change', () => {
    deleteVoiceBtn.disabled = !voiceSelect.value;
    renderLeftVoicesList(loadLocalVoices());
    if (generateStatus.classList.contains('error')) {
      setStatus(generateStatus, '');
    }
  });

  deleteVoiceBtn.addEventListener('click', async () => {
    await removeVoiceById(voiceSelect.value);
  });

  // Shared Audio-to-Text helper (used by both Mic and File Upload)
  async function transcribeAudioBlob(blob, filename) {
    if (!ensureUnlocked(() => transcribeAudioBlob(blob, filename))) return;

    asrStatus.textContent = 'Converting speech to text...';
    asrStatus.className = 'mini-status';

    const formData = new FormData();
    formData.append('audio', blob, filename);

    const res = await fetch('/api/asr/transcribe', {
      method: 'POST',
      headers: { 'x-access-pin': accessPin },
      body: formData
    });
    const data = await res.json();

    if (res.status === 401 && data.code === 'PIN_REQUIRED') {
      clearAccessPin();
      openPinModal(() => transcribeAudioBlob(blob, filename));
      throw new Error(data.error);
    }

    if (!res.ok) {
      throw new Error(data.error || 'Transcription failed.');
    }

    ttsText.value = ttsText.value ? `${ttsText.value.trim()} ${data.text}` : data.text;
    const words = ttsText.value.trim() ? ttsText.value.trim().split(/\s+/).length : 0;
    charCount.textContent = `${words} words · ${ttsText.value.length} chars`;
    updateDurationEstimate();
    asrStatus.textContent = 'Speech converted to text.';
  }

  // Speech-to-Text Microphone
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

      try {
        const wavBlob = await asrRecorder.stop();
        await transcribeAudioBlob(wavBlob, 'speech_input.wav');
      } catch (err) {
        asrStatus.textContent = err.message;
        asrStatus.className = 'mini-status error';
      }
    }
  });

  // Speech-to-Text File Upload
  asrUploadBtn.addEventListener('click', () => {
    asrFileInput.click();
  });

  asrFileInput.addEventListener('change', async () => {
    const file = asrFileInput.files && asrFileInput.files[0];
    if (!file) return;
    const errMsg = validateAudioFile(file);
    if (errMsg) {
      asrStatus.textContent = errMsg;
      asrStatus.className = 'mini-status error';
      asrFileInput.value = '';
      return;
    }
    asrUploadBtn.disabled = true;
    try {
      await transcribeAudioBlob(file, file.name);
    } catch (err) {
      asrStatus.textContent = err.message;
      asrStatus.className = 'mini-status error';
    } finally {
      asrUploadBtn.disabled = false;
      asrFileInput.value = '';
    }
  });

  function estimateBaseSeconds(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return 0;
    const words = trimmed.split(/\s+/).length;
    // Natural speech averages ~2.4 words/sec (~144 wpm) plus brief punctuation pauses
    const wordBased = words / 2.4;
    const charBased = trimmed.length / 14;
    return Math.max(1, (wordBased + charBased) / 2);
  }

  function updateDurationEstimate() {
    const baseSec = estimateBaseSeconds(ttsText.value);
    const speed = Number(speedRange.value) || 1.0;
    const estSec = baseSec > 0 ? Math.max(1, Math.round(baseSec / speed)) : 0;
    estimatedDurationBadge.textContent = `Est. Output: ${formatDuration(estSec)}`;
    return { baseSec, estSec };
  }

  function applyTargetDuration() {
    const baseSec = estimateBaseSeconds(ttsText.value);
    if (baseSec === 0) {
      durationHint.textContent = 'Enter some text first to calculate timing.';
      durationHint.className = 'mini-status error';
      return;
    }

    const mins = Math.max(0, Number(targetMinutesInput.value) || 0);
    const secs = Math.max(0, Number(targetSecondsInput.value) || 0);
    const targetTotal = mins * 60 + secs;

    if (targetTotal <= 0) {
      durationHint.textContent = 'Enter target minutes or seconds greater than 0.';
      durationHint.className = 'mini-status error';
      return;
    }

    const rawSpeed = baseSec / targetTotal;
    const clamped = Math.min(2.0, Math.max(0.5, rawSpeed));
    const snapped = Math.round(clamped * 20) / 20;

    speedRange.value = snapped.toFixed(2);
    speedValue.textContent = `${snapped.toFixed(2)}x`;
    const { estSec } = updateDurationEstimate();

    durationHint.className = 'mini-status';
    if (rawSpeed > 2.0) {
      durationHint.textContent = `Clamped to max 2.00x (~${formatDuration(estSec)} achievable for this script).`;
    } else if (rawSpeed < 0.5) {
      durationHint.textContent = `Clamped to min 0.50x (~${formatDuration(estSec)} achievable for this script).`;
    } else {
      durationHint.textContent = `Speed adjusted to ${snapped.toFixed(2)}x to match ~${formatDuration(estSec)}.`;
    }
  }

  // Textarea char & word counter + live duration estimate
  ttsText.addEventListener('input', () => {
    const words = ttsText.value.trim() ? ttsText.value.trim().split(/\s+/).length : 0;
    charCount.textContent = `${words} words · ${ttsText.value.length} chars`;
    updateDurationEstimate();
    if (generateStatus.classList.contains('error')) {
      setStatus(generateStatus, '');
    }
  });

  [targetMinutesInput, targetSecondsInput].forEach((input) => {
    input.addEventListener('input', () => {
      if (durationHint.classList.contains('error')) {
        durationHint.className = 'mini-status';
        durationHint.textContent = 'Click Match Speed to fit your script into this duration.';
      }
    });
  });

  fitDurationBtn.addEventListener('click', applyTargetDuration);

  // Emotion Pills
  emotionGroup.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-emotion]');
    if (!btn) return;
    emotionGroup.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    selectedEmotion = btn.dataset.emotion;
  });

  // Sliders
  speedRange.addEventListener('input', () => {
    speedValue.textContent = `${Number(speedRange.value).toFixed(2)}x`;
    const { estSec } = updateDurationEstimate();
    if (estSec > 0) {
      durationHint.className = 'mini-status';
      durationHint.textContent = `At ${Number(speedRange.value).toFixed(2)}x, estimated audio is ~${formatDuration(estSec)}.`;
    }
  });

  volumeRange.addEventListener('input', () => {
    const val = Number(volumeRange.value);
    volumeValue.textContent = `${val > 0 ? `+${val}` : val} dB`;
  });

  function renderHistory() {
    if (clipHistory.length === 0) {
      historySection.classList.add('hidden');
      historyList.innerHTML = '';
      return;
    }

    historySection.classList.remove('hidden');
    historyList.innerHTML = '';

    clipHistory.forEach((clip) => {
      const item = document.createElement('div');
      item.className = 'history-item';

      const meta = document.createElement('div');
      meta.className = 'history-meta';
      const title = document.createElement('span');
      title.textContent = `[${clip.emotion}] ${clip.snippet}`;
      const dl = document.createElement('a');
      dl.href = clip.downloadUrl;
      dl.download = clip.filename;
      dl.className = 'link-btn';
      dl.textContent = `Download ${clip.format}`;
      meta.appendChild(title);
      meta.appendChild(dl);

      const audio = document.createElement('audio');
      audio.controls = true;
      audio.src = clip.audioUrl;

      item.appendChild(meta);
      item.appendChild(audio);
      historyList.appendChild(item);
    });
  }

  clearHistoryBtn.addEventListener('click', () => {
    clipHistory.length = 0;
    renderHistory();
  });

  // Generate Speech
  async function generateSpeech() {
    const voiceId = voiceSelect.value;
    const text = ttsText.value.trim();

    if (!voiceId) {
      setStatus(generateStatus, 'Please register or select a Voice ID first.', 'error');
      return;
    }
    if (!text) {
      setStatus(generateStatus, 'Please enter some text to speak.', 'error');
      return;
    }
    if (!ensureUnlocked(generateSpeech)) return;

    generateBtn.disabled = true;
    generateLoader.classList.remove('hidden');
    generateBtnText.textContent = 'Generating...';
    setStatus(generateStatus, 'Generating speech...', 'loading');

    try {
      const res = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-access-pin': accessPin
        },
        body: JSON.stringify({
          voiceId,
          text,
          emotion: selectedEmotion,
          stylePrompt: stylePromptInput.value.trim(),
          speed: Number(speedRange.value),
          volume: Number(volumeRange.value),
          format: formatSelect.value
        })
      });
      const data = await res.json();

      if (res.status === 401 && data.code === 'PIN_REQUIRED') {
        clearAccessPin();
        openPinModal(generateSpeech);
        throw new Error(data.error);
      }

      if (!res.ok) {
        throw new Error(data.error || 'Speech generation failed.');
      }

      outputAudio.src = data.audioUrl;
      downloadBtn.href = data.downloadUrl;
      downloadBtn.download = data.filename;
      downloadBtn.textContent = `Download ${data.format}`;
      outputContainer.classList.remove('hidden');

      clipHistory.unshift({
        audioUrl: data.audioUrl,
        downloadUrl: data.downloadUrl,
        filename: data.filename,
        format: data.format,
        emotion: data.emotion,
        snippet: text.length > 42 ? `${text.slice(0, 42)}...` : text
      });
      if (clipHistory.length > 5) clipHistory.pop();
      renderHistory();

      setStatus(
        generateStatus,
        `Generated ${data.format} (${data.emotion}, ${Number(data.speed).toFixed(2)}x).`,
        'success'
      );
    } catch (err) {
      setStatus(generateStatus, err.message, 'error');
    } finally {
      generateBtn.disabled = false;
      generateLoader.classList.add('hidden');
      generateBtnText.textContent = 'Generate Speech';
    }
  }

  generateBtn.addEventListener('click', generateSpeech);

  updateLockUI();
  loadConfig();
})();
