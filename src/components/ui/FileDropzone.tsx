import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, ImageUp, RefreshCw, X } from 'lucide-react'
import { readFileAsDataURL, sleep } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { Button } from './Button'

type Phase = 'idle' | 'uploading' | 'camera'

export function FileDropzone({
  onImage,
  label = 'Upload an image',
  hint = 'PNG or JPG. Drag and drop, browse, or use your camera',
  allowCamera = true,
  cameraOnly = false,
}: {
  onImage: (dataUrl: string, source: 'camera' | 'upload') => void
  label?: string
  hint?: string
  allowCamera?: boolean
  /** ward policy: only the in-app camera is accepted, no file upload */
  cameraOnly?: boolean
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  // Callback ref: wire the live stream to the <video> the instant it mounts.
  // An effect keyed on `phase` fires while AnimatePresence is still animating the
  // old view out, so the <video> is not in the DOM yet and the preview stays
  // black. A callback ref runs exactly when the node appears.
  const attachVideo = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node
    if (node && streamRef.current && node.srcObject !== streamRef.current) {
      node.srcObject = streamRef.current
      void node.play().catch(() => {})
    }
  }, [])

  const ingest = useCallback(
    async (dataUrl: string, source: 'camera' | 'upload') => {
      setPhase('uploading')
      setProgress(0)
      for (let p = 0; p <= 100; p += 8 + Math.random() * 12) {
        setProgress(Math.min(100, p))
        await sleep(55)
      }
      setProgress(100)
      await sleep(240)
      onImage(dataUrl, source)
      setPhase('idle')
      setProgress(0)
    },
    [onImage],
  )

  const handleFile = useCallback(
    async (file: File | undefined) => {
      setError(null)
      if (!file) return
      if (!file.type.startsWith('image/')) {
        setError('That file is not an image.')
        return
      }
      if (file.size > 8 * 1024 * 1024) {
        setError('Image is larger than 8 MB.')
        return
      }
      const dataUrl = await readFileAsDataURL(file)
      await ingest(dataUrl, 'upload')
    },
    [ingest],
  )

  const startCamera = useCallback(async () => {
    setError(null)
    // getUserMedia only exists in a secure context. On a phone opened over a
    // plain-HTTP LAN address (http://192.168.x.x:5173) it is undefined, so say
    // that plainly instead of a generic "camera unavailable".
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(
        'The camera needs HTTPS. It works on localhost and on the deployed site, but not over a plain http:// address. Use Browse files here, or open the deployed URL.',
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      setPhase('camera')
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      setError(
        name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow it in the browser address bar, then try again.'
          : name === 'NotFoundError'
            ? 'No camera was found on this device. Use Browse files instead.'
            : name === 'NotReadableError'
              ? 'The camera is already in use by another app. Close it and try again.'
              : 'Could not start the camera. Use Browse files instead.',
      )
    }
  }, [])

  const snap = useCallback(async () => {
    const video = videoRef.current
    if (!video) return
    const w = video.videoWidth || 960
    const h = video.videoHeight || 640
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(video, 0, 0, w, h)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9)
    stopCamera()
    await ingest(dataUrl, 'camera')
  }, [ingest, stopCamera])

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <AnimatePresence initial={false}>
        {phase === 'camera' ? (
          <motion.div
            key="camera"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="overflow-hidden rounded-card border border-line bg-navy-900"
          >
            <div className="relative aspect-[3/2] w-full">
              <video ref={attachVideo} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-4 rounded-lg border border-white/30" />
              <button
                onClick={() => {
                  stopCamera()
                  setPhase('idle')
                }}
                className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white hover:bg-black/60"
                aria-label="Close camera"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-center gap-3 bg-paper p-3">
              <Button variant="secondary" size="sm" onClick={() => { stopCamera(); setPhase('idle') }}>
                Cancel
              </Button>
              <Button size="sm" onClick={snap}>
                <Camera className="h-4 w-4" /> Capture photo
              </Button>
            </div>
          </motion.div>
        ) : phase === 'uploading' ? (
          <motion.div
            key="uploading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col items-center justify-center rounded-card border border-line bg-paper px-6 py-12"
          >
            <RefreshCw className="h-6 w-6 animate-spin text-civic" />
            <p className="mt-3 text-[13px] font-semibold text-ink">Uploading image…</p>
            <div className="mt-3 h-2 w-56 overflow-hidden rounded-pill bg-navy-50">
              <motion.div
                className="h-full rounded-pill bg-civic"
                animate={{ width: `${progress}%` }}
                transition={{ ease: 'linear' }}
              />
            </div>
            <p className="mt-2 text-[11px] tabular-nums text-ink-faint">{Math.round(progress)}%</p>
          </motion.div>
        ) : (
          <motion.div
            key="idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              handleFile(e.dataTransfer.files?.[0])
            }}
            className={cn(
              'flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors',
              dragging ? 'border-civic bg-civic-50/50' : 'border-line bg-canvas/50',
            )}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-civic shadow-inset">
              <ImageUp className="h-6 w-6" />
            </div>
            <p className="mt-3 text-[14px] font-bold text-ink">{label}</p>
            <p className="mt-1 max-w-xs text-[12.5px] text-ink-soft">{hint}</p>
            {cameraOnly && (
              <p className="mt-2 max-w-xs rounded-md bg-amber-soft px-2.5 py-1.5 text-[11.5px] font-medium text-amber-ink">
                This ward prefers the in-app camera. An uploaded photo still works but is held for
                authenticity review.
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                size="sm"
                variant={cameraOnly ? 'secondary' : 'primary'}
                onClick={() => inputRef.current?.click()}
              >
                <ImageUp className="h-4 w-4" /> Browse files
              </Button>
              {allowCamera && (
                <Button size="sm" variant={cameraOnly ? 'primary' : 'secondary'} onClick={startCamera}>
                  <Camera className="h-4 w-4" /> Use camera
                </Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && <p className="mt-2 text-[12px] font-medium text-danger">{error}</p>}
    </div>
  )
}
