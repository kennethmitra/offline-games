/** Playwright loads this directly in each browser to connect their microphones with PCM. */
(() => {
  let micContext;
  let mic;
  const injected = new WeakSet();
  // Feed the real capture worklet from each receiving browser's audio clock.
  // Bridging two independent contexts inside one virtual phone introduces sample slips
  // unrelated to the modem. The file-backed mic test exercises the OS media stream path.
  const streams = new WeakSet();
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { configurable: true, value: async () => {
    const stream = new MediaStream();
    streams.add(stream);
    return stream;
  } });
  const nativeSource = AudioContext.prototype.createMediaStreamSource;
  AudioContext.prototype.createMediaStreamSource = function (stream) {
    if (!streams.has(stream)) return nativeSource.call(this, stream);
    micContext = this;
    mic = this.createGain();
    const silence = this.createConstantSource();
    silence.offset.value = 0;
    silence.connect(mic);
    silence.start();
    return mic;
  };
  window.playIntoMic = ({ rate, pcm }) => {
    if (!mic) return;
    const bytes = Uint8Array.from(atob(pcm), c => c.charCodeAt(0));
    const samples = new Float32Array(bytes.buffer);
    const buffer = micContext.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const source = micContext.createBufferSource();
    injected.add(source);
    source.buffer = buffer;
    const gain = micContext.createGain();
    gain.gain.value = 0.12; // Simulated propagation loss.
    source.connect(gain).connect(mic);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    const start = micContext.currentTime;
    source.start(start);
    return { start, end: start + buffer.duration };
  };
  // Deliver the PCM after the app's speaker gain, including the user's transmit volume.
  const outputs = new WeakMap();
  const connect = AudioBufferSourceNode.prototype.connect;
  AudioBufferSourceNode.prototype.connect = function (node, ...args) {
    if (node instanceof GainNode) outputs.set(this, node);
    return connect.call(this, node, ...args);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer && !injected.has(this)) {
      const volume = outputs.get(this)?.gain.value ?? 1;
      const samples = this.buffer.getChannelData(0).map(sample => sample * volume);
      const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      void window.sendToOtherPhone({ rate: this.buffer.sampleRate, pcm: btoa(binary), volume });
      this.disconnect(); // Keep the test silent on the local machine.
    }
    start.apply(this, args);
  };
})();
