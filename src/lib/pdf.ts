import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import type { Report } from '@/types'
import { CATEGORY_META, STATUS_META, SEVERITY_META, VERDICT_META } from './catalog'
import { fmtCoords, fmtDateTime, sleep } from './utils'

// Palette follows the app (src/index.css): deep forest ink, emerald accent, mint highlight. Light values suit white paper.
const NAVY: [number, number, number] = [11, 36, 28] // header band, the app's dark-theme canvas green
const CIVIC: [number, number, number] = [14, 134, 112] // --c-civic
const MINT: [number, number, number] = [134, 240, 192] // --c-civic-bright (dark theme), used on the dark band
const INK: [number, number, number] = [15, 42, 31] // --c-ink
const SOFT: [number, number, number] = [84, 104, 94] // muted green-grey text
const LINE: [number, number, number] = [200, 220, 208] // hairlines
const PANEL: [number, number, number] = [240, 247, 242] // alternating rows and cards
const TONE: Record<string, [number, number, number]> = {
  emerald: [14, 130, 96], // --c-emerald
  amber: [201, 112, 24], // --c-amber
  danger: [196, 58, 50], // --c-danger
  civic: CIVIC,
}

async function rasterize(svgDataUrl: string, w: number, h: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.86))
    }
    img.onerror = reject
    img.src = svgDataUrl
  })
}

export interface PdfResult {
  blob: Blob
  fileName: string
}

export async function generateEvidencePdf(
  report: Report,
  onProgress?: (pct: number, label: string) => void,
): Promise<PdfResult> {
  const step = async (pct: number, label: string, ms = 320) => {
    onProgress?.(pct, label)
    await sleep(ms)
  }

  await step(8, 'Preparing inspection document')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = 210
  const margin = 16
  const contentW = pageW - margin * 2
  let y = 0

  // ---- Header band ---------------------------------------------------
  doc.setFillColor(...NAVY)
  doc.rect(0, 0, pageW, 30, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('THIRD EYE', margin, 13)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...MINT)
  doc.text('CIVIC INTELLIGENCE PLATFORM', margin, 19)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(255, 255, 255)
  doc.text('MUNICIPAL INSPECTION AND VERIFICATION REPORT', pageW - margin, 13, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...MINT)
  doc.text(`Reference ${report.id}`, pageW - margin, 19, { align: 'right' })

  const statusTone = TONE[STATUS_META[report.status].tone] ?? CIVIC
  doc.setFillColor(...statusTone)
  doc.rect(0, 30, pageW, 2.2, 'F')
  y = 42

  // ---- Case summary line -------------------------------------------
  doc.setTextColor(...INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(report.title, margin, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...SOFT)
  doc.text(
    `${CATEGORY_META[report.category].label}  ·  Status: ${STATUS_META[report.status].label}  ·  Severity: ${SEVERITY_META[report.severity].label}`,
    margin,
    y,
  )
  y += 8

  // ---- Metadata grid ---------------------------------------------
  const rows: [string, string][] = [
    ['Report ID', report.id],
    ['Category', CATEGORY_META[report.category].label],
    ['Filed', fmtDateTime(report.createdAt)],
    ['Last updated', fmtDateTime(report.updatedAt)],
    ['Reporter', report.reporter.email ? `${report.reporter.name} (${report.reporter.email})` : report.reporter.name],
    ['GPS coordinates', fmtCoords(report.location.lat, report.location.lng)],
    ['Locality', report.location.label ?? 'Not recorded'],
    [
      'Fix accuracy',
      report.location.accuracy ? `±${Math.round(report.location.accuracy)} m` : 'Not recorded',
    ],
  ]
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.2)
  const rowH = 7
  rows.forEach((r, i) => {
    const ry = y + i * rowH
    if (i % 2 === 0) {
      doc.setFillColor(...PANEL)
      doc.rect(margin, ry - 4.6, contentW, rowH, 'F')
    }
    doc.setTextColor(...SOFT)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.text(r[0].toUpperCase(), margin + 2, ry)
    doc.setTextColor(...INK)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.text(r[1], margin + 46, ry)
  })
  y += rows.length * rowH + 4
  doc.setDrawColor(...LINE)
  doc.line(margin, y, pageW - margin, y)
  y += 8

  // ---- Imagery ----------------------------------------------------
  await step(34, 'Rendering before / after imagery', 420)
  const imgW = (contentW - 6) / 2
  const imgH = imgW * 0.66
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...INK)
  doc.text('EVIDENCE IMAGERY', margin, y)
  y += 4

  const before = await rasterize(report.beforeImage, 640, 420)
  doc.addImage(before, 'JPEG', margin, y, imgW, imgH)
  doc.setDrawColor(...LINE)
  doc.rect(margin, y, imgW, imgH)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...SOFT)
  doc.text('BEFORE, as reported', margin + 1, y + imgH + 4)

  if (report.afterImage) {
    const after = await rasterize(report.afterImage, 640, 420)
    doc.addImage(after, 'JPEG', margin + imgW + 6, y, imgW, imgH)
    doc.rect(margin + imgW + 6, y, imgW, imgH)
    doc.text('AFTER, following remediation', margin + imgW + 7, y + imgH + 4)
  } else {
    doc.setFillColor(...PANEL)
    doc.rect(margin + imgW + 6, y, imgW, imgH, 'F')
    doc.rect(margin + imgW + 6, y, imgW, imgH)
    doc.text('AFTER, not yet submitted', margin + imgW + 7, y + imgH + 4)
  }
  y += imgH + 10

  // ---- Detection results ---------------------------------------
  await step(58, 'Embedding detection results', 360)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...INK)
  doc.text('AI DETECTION', margin, y)
  y += 5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  if (report.detection) {
    doc.setTextColor(...INK)
    doc.text(
      `${report.detection.summary}  ·  confidence ${report.detection.confidence}%`,
      margin,
      y,
    )
    y += 5
    doc.setTextColor(...SOFT)
    doc.setFontSize(8)
    doc.text(`Model: ${report.detection.model}`, margin, y)
    y += 5
    report.detection.notes.forEach((n) => {
      const lines = doc.splitTextToSize(`•  ${n}`, contentW)
      doc.text(lines, margin, y)
      y += lines.length * 4
    })
  } else {
    doc.setTextColor(...SOFT)
    doc.text('Detection pending.', margin, y)
    y += 5
  }
  y += 4

  // ---- Verification callout ----------------------------------
  if (report.comparison) {
    const v = report.comparison
    const vt = TONE[VERDICT_META[v.verdict].tone]
    const boxH = 40
    doc.setFillColor(...PANEL)
    doc.setDrawColor(...vt)
    doc.setLineWidth(0.5)
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD')
    doc.setFillColor(...vt)
    doc.roundedRect(margin, y, 3, boxH, 1, 1, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...vt)
    doc.text(`VERDICT: ${VERDICT_META[v.verdict].label.toUpperCase()}`, margin + 6, y + 8)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...SOFT)
    doc.text(
      `Scene similarity ${v.similarity}%   ·   Resolution confidence ${v.resolutionConfidence}%   ·   ${v.model}`,
      margin + 6,
      y + 13,
    )
    doc.setTextColor(...INK)
    doc.setFontSize(8.5)
    const exp = doc.splitTextToSize(v.explanation, contentW - 12)
    doc.text(exp, margin + 6, y + 19)
    y += boxH + 8
  } else if (report.resolvedVia === 'community' && report.confirmations?.length) {
    const fixed = report.confirmations.filter((c) => c.verdict === 'fixed')
    const people = new Set(fixed.map((c) => c.by))
    const boxH = 34
    doc.setFillColor(...PANEL)
    doc.setDrawColor(...TONE.emerald)
    doc.setLineWidth(0.5)
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD')
    doc.setFillColor(...TONE.emerald)
    doc.roundedRect(margin, y, 3, boxH, 1, 1, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...TONE.emerald)
    doc.text('RESOLUTION: COMMUNITY CONFIRMED', margin + 6, y + 8)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...SOFT)
    doc.text(
      `${people.size} independent citizen confirmations near the reported location`,
      margin + 6,
      y + 13,
    )
    doc.setTextColor(...INK)
    doc.setFontSize(8.5)
    const list = [...people].join(', ')
    doc.text(doc.splitTextToSize(`Confirmed by: ${list}`, contentW - 12), margin + 6, y + 19)
    y += boxH + 8
  }

  // ---- QR + footer ------------------------------------------
  await step(78, 'Generating verification QR code', 340)
  const reportUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://thirdeye.city'}/reports/${report.id}`
  const qr = await QRCode.toDataURL(reportUrl, { margin: 0, width: 256, color: { dark: '#0F2A1F', light: '#ffffff' } })

  const footerY = 268
  doc.setDrawColor(...LINE)
  doc.line(margin, footerY - 6, pageW - margin, footerY - 6)
  doc.addImage(qr, 'PNG', margin, footerY - 2, 22, 22)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...INK)
  doc.text('Scan to open the live case record', margin + 26, footerY + 2)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...SOFT)
  doc.text(reportUrl, margin + 26, footerY + 6)
  const disclaimer =
    'This document is a machine-assisted inspection summary generated by Third Eye. Detection and verification ' +
    'figures are model estimates intended to support, not replace, review by an authorised municipal officer.'
  doc.text(doc.splitTextToSize(disclaimer, contentW - 26), margin + 26, footerY + 11)
  doc.setFontSize(7)
  doc.text(
    `Generated ${fmtDateTime(new Date().toISOString())}   ·   ${report.id}   ·   Page 1 of 1`,
    margin,
    290,
  )

  await step(94, 'Finalising PDF', 260)
  const blob = doc.output('blob')
  await step(100, 'Evidence report ready', 120)
  return { blob, fileName: `ThirdEye-Evidence-${report.id}.pdf` }
}
