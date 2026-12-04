/* AudioWorklet runs on the browser's audio thread. Keep up to six seconds per utterance. */
class Utterance extends AudioWorkletProcessor {
  constructor() {
    super();
    this.parts = [];
    this.lead = [];
    this.size = 0;
    this.silence = 0;
    this.speaking = false;
    this.port.onmessage = (event) => {
      if (event.data === 'finish') this.flush();
    };
  }
  process(inputs) {
    const frame = inputs[0]?.[0];
    if (!frame?.length) return true;
    let power = 0;
    for (const value of frame) power += value * value;
    const loud = power / frame.length > 0.000075;
    const copy = new Float32Array(frame);
    if (!this.speaking) {
      this.lead.push(copy);
      if (this.lead.length > 20) this.lead.shift();
      if (!loud) return true;
      this.parts = this.lead;
      this.lead = [];
      this.size = this.parts.reduce((n, f) => n + f.length, 0);
      this.speaking = true;
      this.silence = 0;
    } else {
      this.parts.push(copy);
      this.size += copy.length;
      this.silence = loud ? 0 : this.silence + copy.length;
    }
    if (this.silence >= sampleRate * 0.55 || this.size >= sampleRate * 6) {
      this.flush();
    }
    return true;
  }
  flush() {
    const pcm = new Int16Array(this.size);
    let pos = 0;
    for (const part of this.parts)
      for (const value of part)
        pcm[pos++] = Math.max(-32768, Math.min(32767, Math.round(value * 32768)));
    this.port.postMessage(pcm.buffer, [pcm.buffer]);
    this.parts = [];
    this.size = 0;
    this.speaking = false;
  }
}
registerProcessor('utterance', Utterance);
