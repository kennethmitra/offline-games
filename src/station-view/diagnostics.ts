import { POINTS } from '../modem/psk'
import type { FrameResult } from '../modem/demodulator'
import { Signal, type TransmissionTiming, type WaitStage } from '../net/table'

/** Plot equalized symbols at a fixed scale so successive frames can be compared. */
export function drawConstellation(canvas: HTMLCanvasElement, frame?: FrameResult): void {
  const g = canvas.getContext('2d')
  if (!g) return
  const size = canvas.width
  const center = size / 2
  const margin = 22
  const scale = (center - margin) / 1.5
  g.clearRect(0, 0, size, size)
  g.lineWidth = 1.5
  for (const value of [-1, -0.5, 0, 0.5, 1]) {
    const at = center + value * scale
    g.strokeStyle = value === 0 ? '#536e61' : '#bcc8a9'
    g.beginPath()
    g.moveTo(at, margin); g.lineTo(at, size - margin)
    g.moveTo(margin, at); g.lineTo(size - margin, at)
    g.stroke()
  }
  // Leave the target centers open so a clean frame's tight clusters are visible.
  g.strokeStyle = '#263d37'
  g.lineWidth = 2
  for (const [i, q] of POINTS[frame?.mode ?? 'qpsk']) {
    const x = center + i * scale
    const y = center - q * scale
    g.beginPath()
    g.moveTo(x - 13, y); g.lineTo(x - 6, y)
    g.moveTo(x + 6, y); g.lineTo(x + 13, y)
    g.moveTo(x, y - 13); g.lineTo(x, y - 6)
    g.moveTo(x, y + 6); g.lineTo(x, y + 13)
    g.stroke()
  }
  if (frame) {
    g.save()
    g.beginPath()
    g.rect(margin, margin, size - 2 * margin, size - 2 * margin)
    g.clip()
    g.fillStyle = frame.ok ? '#004e48dd' : '#943018dd'
    const points = frame.constellation
    for (let i = 0; i < points.length; i += 2) {
      g.beginPath()
      g.arc(center + points[i] * scale, center - points[i + 1] * scale, 5.5, 0, 2 * Math.PI)
      g.fill()
    }
    g.restore()
  }
  g.fillStyle = '#243e33'
  g.font = 'bold 23px system-ui'
  g.fillText('Q', center + 6, 24)
  g.fillText('I', size - 18, center - 4)
}

export const txLabels: Record<TransmissionTiming['stage'], string> = {
  queued: 'Queued', turnaround: 'Waiting for radio turnaround', busy: 'Channel busy',
  backoff: 'Checking for a clear channel', audio: 'Preparing audio', playing: 'Transmitting',
  sent: 'Sent', failed: 'Transmission failed', cancelled: 'Cancelled',
}

export const signalLabels: Record<Signal, string> = {
  [Signal.Join]: 'Join request', [Signal.Welcome]: 'Welcome', [Signal.Receipt]: 'Receipt',
  [Signal.RollCall]: 'Roll call', [Signal.Text]: 'Text',
  [Signal.SpeedBlock]: 'Speed block', [Signal.SpeedRequest]: 'Receipt request', [Signal.SpeedReport]: 'Speed receipt', [Signal.TextReceipt]: 'Text receipt',
}
const waitLabels: Record<WaitStage, string> = {
  queued: 'Queue', turnaround: 'Turnaround', busy: 'Busy channel', backoff: 'Channel check', audio: 'Audio setup',
}

export function duration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`
}

export function waitBreakdown(timing: TransmissionTiming): string {
  return (Object.keys(waitLabels) as WaitStage[]).filter(stage => timing.waits[stage] >= 5)
    .map(stage => `${waitLabels[stage]} ${duration(timing.waits[stage])}`).join(' · ')
}
