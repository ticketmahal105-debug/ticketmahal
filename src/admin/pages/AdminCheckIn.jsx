import { useState, useEffect, useRef, useCallback } from 'react';
import jsQR from 'jsqr';
import {
  QrCode, Camera, CameraOff, SwitchCamera, Search, CheckCircle2,
  AlertTriangle, XCircle, ShieldCheck, Volume2, VolumeX, RefreshCw, FileSpreadsheet
} from 'lucide-react';
import { getAdminEvents } from '../../services/eventsService';
import { adminFetch } from '../../utils/adminApi';
import { formatGstDateTime, formatGstDate, formatGstTime } from '../../utils/dateUtils';
import { exportTicketMahalFullReport } from '../../utils/excelReportGenerator';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission } from '../../utils/rbacUtils';

export default function AdminCheckIn() {
  const { staffProfile } = useAuth();
  const canReverse = hasPermission(staffProfile, 'reverse_checkin');

  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [sessionShowtime, setSessionShowtime] = useState('07:30 PM');
  const [gateName, setGateName] = useState('Main Gate A');
  const [checkInMode, setCheckInMode] = useState('demo'); // 'live' | 'demo' — explicit Demo Check-In Mode banner when in demo
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [bookings, setBookings] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [checkIns, setCheckIns] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  const [manualInput, setManualInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanResult, setScanResult] = useState(null);

  // Camera Scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [facingMode, setFacingMode] = useState('environment');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScannedRef = useRef({ code: '', ts: 0 });

  const loadCheckInWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const [{ data: evData }, resBookings] = await Promise.all([
        getAdminEvents({ adminScope: true }),
        adminFetch('/api/admin-bookings'),
      ]);
      if (Array.isArray(evData) && evData.length > 0) {
        setEvents(evData);
        setSelectedEventId((prev) => prev || evData[0].id);
        if (evData[0]?.start_time) setSessionShowtime(formatGstTime(evData[0].start_time));
      }
      if (resBookings.ok) {
        const json = await resBookings.json();
        if (json.success) {
          setBookings(json.bookings || []);
          setTickets(json.tickets || []);
          setCheckIns(json.checkIns || []);
        }
      }
    } catch (_) {}
    setLoadingData(false);
  }, []);

  useEffect(() => {
    loadCheckInWorkspace();
  }, [loadCheckInWorkspace]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const playTone = useCallback((isValid) => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      if (navigator.vibrate) navigator.vibrate(isValid ? 120 : [80, 60, 140]);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isValid ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(isValid ? 880 : 220, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch (_) {}
  }, [soundEnabled]);

  const performServerVerification = useCallback(async (rawToken) => {
    const clean = String(rawToken || '').trim();
    if (!clean || verifying) return;

    setVerifying(true);
    try {
      const res = await adminFetch('/api/verify-ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: clean,
          eventId: selectedEventId || null,
          sessionId: sessionShowtime || null,
          mode: checkInMode,
          gate: gateName,
          checkIn: true,
          staffScan: true,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Unable to verify ticket. Please check your connection and try again.');
      }
      const json = await res.json();
      setScanResult(json);
      playTone(Boolean(json.valid));
      await loadCheckInWorkspace();
    } catch (_) {
      // Strictly never approve tickets offline
      setScanResult({
        valid: false,
        status: 'NETWORK_ERROR',
        message: 'Unable to verify ticket. Please check your connection and try again.',
      });
      playTone(false);
    } finally {
      setVerifying(false);
    }
  }, [verifying, selectedEventId, sessionShowtime, checkInMode, gateName, playTone, loadCheckInWorkspace]);

  const scanFrameLoop = useCallback(() => {
    if (!videoRef.current || !canvasRef.current || !streamRef.current) return;
    const video = videoRef.current;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
        if (code?.data) {
          const now = Date.now();
          if (code.data !== lastScannedRef.current.code || now - lastScannedRef.current.ts > 3500) {
            lastScannedRef.current = { code: code.data, ts: now };
            performServerVerification(code.data);
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrameLoop);
  }, [performServerVerification]);

  const startCamera = async (nextFacing = facingMode) => {
    stopCamera();
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser/context (requires HTTPS or localhost). Use Manual Ticket ID entry.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
          rafRef.current = requestAnimationFrame(scanFrameLoop);
        }
      }, 80);
    } catch (err) {
      setCameraError(
        err.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access in browser settings or use Manual Ticket Entry below.'
          : `Unable to start camera (${err.message}). Use Manual Ticket ID entry below.`
      );
    }
  };

  const selectedEvent = events.find((e) => e.id === selectedEventId || e.slug === selectedEventId) || null;
  const eventTickets = tickets.filter((t) => {
    if (!selectedEventId) return true;
    const matchEv = t.event_id === selectedEventId || t.events?.id === selectedEventId;
    if (!matchEv) return false;
    const parentBooking = bookings.find((b) => b.booking_number === t.booking_reference || b.id === t.booking_id);
    const isDemo = parentBooking
      ? (parentBooking.payment_status === 'demo_paid' || parentBooking.payment_provider === 'demo' || parentBooking.payment_mode === 'demo')
      : t.payment_mode === 'demo';
    return checkInMode === 'demo' ? isDemo : !isDemo;
  });

  const eligibleTickets = eventTickets.filter((t) => t.status !== 'cancelled' && t.status !== 'refunded');
  const checkedInTickets = eligibleTickets.filter((t) => t.status === 'used' || t.status === 'checked_in' || Boolean(t.checked_in_at || t.used_at));
  const remainingAdmissions = Math.max(0, eligibleTickets.length - checkedInTickets.length);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    performServerVerification(manualInput.trim());
    setManualInput('');
  };

  const handleReverseCheckIn = async (ticketNumber) => {
    if (!canReverse || !ticketNumber) return;
    const reason = window.prompt(`Super Admin Reversal: Enter mandatory reason for reversing check-in on ${ticketNumber}:`);
    if (!reason || !reason.trim()) return;
    const res = await adminFetch('/api/admin-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reverse_checkin',
        ticket_number: ticketNumber,
        reason: reason.trim(),
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      alert(json.error || 'Reversal failed.');
    } else {
      setScanResult(null);
      await loadCheckInWorkspace();
    }
  };

  const handleExportCheckIns = () => {
    exportTicketMahalFullReport({
      bookings,
      tickets: eventTickets,
      events: selectedEvent ? [selectedEvent] : events,
      checkIns,
      filename: `Ticket-Mahal-CheckIns-${selectedEvent?.slug || 'All'}.xlsx`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Mode Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">
            Event Entrance & QR Scanner
          </h1>
          <p className="text-ticket-charcoal/60 text-sm">
            Real-time cryptographic ticket verification, atomic admission locking, and session attendance tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2.5 rounded-xl border border-ticket-beige bg-white text-ticket-charcoal/70 hover:border-ticket-burgundy"
            title={soundEnabled ? 'Mute Beep' : 'Enable Audio Beep'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            type="button"
            onClick={loadCheckInWorkspace}
            className="p-2.5 rounded-xl border border-ticket-beige bg-white text-ticket-charcoal/70 hover:border-ticket-burgundy"
            title="Refresh Counts"
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            onClick={handleExportCheckIns}
            className="px-4 py-2.5 bg-ticket-charcoal text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5"
          >
            <FileSpreadsheet size={15} /> Export Check-ins
          </button>
        </div>
      </div>

      {/* Mode Banner: Explicit Demo vs Live Separation */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
        checkInMode === 'demo'
          ? 'bg-amber-50 border-amber-300 text-amber-900'
          : 'bg-emerald-50 border-emerald-300 text-emerald-900'
      }`}>
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
          <ShieldCheck size={18} />
          <span>
            {checkInMode === 'demo'
              ? 'DEMO CHECK-IN MODE ACTIVE — Test & demo tickets can be verified without counting toward genuine live admissions.'
              : 'LIVE ADMISSION MODE — Rejects test/demo tickets automatically. N-Genius live sales verification enabled.'}
          </span>
        </div>
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-black/10 text-xs font-bold">
          <button
            type="button"
            onClick={() => setCheckInMode('demo')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              checkInMode === 'demo' ? 'bg-amber-600 text-white' : 'text-ticket-charcoal/60'
            }`}
          >
            DEMO MODE
          </button>
          <button
            type="button"
            onClick={() => setCheckInMode('live')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              checkInMode === 'live' ? 'bg-emerald-700 text-white' : 'text-ticket-charcoal/60'
            }`}
          >
            LIVE MODE
          </button>
        </div>
      </div>

      {/* Event & Session Selection + Attendance Stats */}
      <div className="bg-ticket-white border border-ticket-beige/70 rounded-3xl p-5 shadow-sm space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">Select Assigned Event</label>
            <select
              value={selectedEventId}
              onChange={(e) => {
                const ev = events.find((item) => item.id === e.target.value);
                setSelectedEventId(e.target.value);
                if (ev?.start_time) setSessionShowtime(formatGstTime(ev.start_time));
                setScanResult(null);
              }}
              className="w-full px-3.5 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm font-semibold outline-none"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.event_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">Session / Showtime</label>
            <input
              type="text"
              value={sessionShowtime}
              onChange={(e) => setSessionShowtime(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm font-mono outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">Entrance Gate / Scanner</label>
            <input
              type="text"
              value={gateName}
              onChange={(e) => setGateName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm outline-none"
            />
          </div>
        </div>

        {selectedEvent && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-3 border-t border-ticket-beige/50">
            <div className="flex items-center gap-3.5">
              {selectedEvent.event_image && (
                <img src={selectedEvent.event_image} alt={selectedEvent.event_name} className="w-12 h-16 object-cover rounded-xl border border-ticket-beige" />
              )}
              <div>
                <h2 className="font-playfair text-lg font-bold text-ticket-charcoal">{selectedEvent.event_name}</h2>
                <p className="text-xs text-ticket-charcoal/60">
                  {formatGstDate(selectedEvent.event_date)} &bull; {sessionShowtime} GST &bull; {selectedEvent.venue_name}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 w-full sm:w-auto text-center">
              <div className="px-4 py-2 rounded-2xl bg-ticket-ivory border border-ticket-beige">
                <span className="block text-[10px] uppercase font-bold text-ticket-charcoal/50">Eligible</span>
                <span className="font-mono text-lg font-extrabold text-ticket-charcoal">{loadingData ? '—' : eligibleTickets.length}</span>
              </div>
              <div className="px-4 py-2 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="block text-[10px] uppercase font-bold text-emerald-700">Checked-In</span>
                <span className="font-mono text-lg font-extrabold text-emerald-800">{loadingData ? '—' : checkedInTickets.length}</span>
              </div>
              <div className="px-4 py-2 rounded-2xl bg-ticket-burgundy/10 border border-ticket-burgundy/20">
                <span className="block text-[10px] uppercase font-bold text-ticket-burgundy">Remaining</span>
                <span className="font-mono text-lg font-extrabold text-ticket-burgundy">{loadingData ? '—' : remainingAdmissions}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Scanner & Verification Result Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Camera + Manual Scanner Card */}
        <div className="bg-ticket-white border border-ticket-beige/70 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
              <QrCode size={20} className="text-ticket-burgundy" /> Camera QR Scanner
            </h3>
            <div className="flex items-center gap-2">
              {cameraActive ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'environment' ? 'user' : 'environment';
                      setFacingMode(next);
                      startCamera(next);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-ticket-beige text-xs font-bold flex items-center gap-1.5"
                  >
                    <SwitchCamera size={14} /> Flip
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <CameraOff size={14} /> Stop Camera
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="px-4 py-2 rounded-xl bg-ticket-burgundy text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 hover:bg-[#601822]"
                >
                  <Camera size={15} /> Start Camera Scanner
                </button>
              )}
            </div>
          </div>

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs">
              {cameraError}
            </div>
          )}

          {/* Camera Viewport */}
          <div className="relative aspect-video bg-ticket-charcoal/95 rounded-2xl overflow-hidden flex items-center justify-center border border-ticket-beige">
            {cameraActive ? (
              <>
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="w-48 h-48 border-2 border-ticket-gold rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
              </>
            ) : (
              <div className="text-center text-white/70 p-6 space-y-2">
                <QrCode size={42} className="mx-auto text-ticket-gold/70" />
                <p className="text-xs">Press &ldquo;Start Camera Scanner&rdquo; or enter a Ticket ID / QR token manually below.</p>
              </div>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          {/* Manual Fallback Entry */}
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" />
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Manual Ticket ID or QR token (e.g. TKT-TM-...)"
                className="w-full pl-10 pr-4 py-3 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm font-mono outline-none focus:border-ticket-burgundy"
              />
            </div>
            <button
              type="submit"
              disabled={verifying || !manualInput.trim()}
              className="px-5 py-3 bg-ticket-charcoal text-white rounded-xl text-xs font-bold uppercase tracking-wider disabled:opacity-40 cursor-pointer"
            >
              {verifying ? 'Checking...' : 'Verify & Admit'}
            </button>
          </form>
        </div>

        {/* Live Scan Verification Outcome Card */}
        <div className="bg-ticket-white border border-ticket-beige/70 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="font-playfair text-xl font-bold text-ticket-charcoal mb-4">
              Admission Result
            </h3>

            {!scanResult ? (
              <div className="py-16 text-center bg-ticket-ivory/50 border border-dashed border-ticket-beige rounded-2xl text-ticket-charcoal/50 text-sm">
                Ready for scan. Aim camera at guest QR code or submit Ticket ID.
              </div>
            ) : scanResult.valid ? (
              <div className="p-6 rounded-2xl bg-emerald-50 border-2 border-emerald-500 text-emerald-950 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-emerald-700 font-extrabold text-lg">
                    <CheckCircle2 size={28} />
                    <span>VALID TICKET — ENTRY APPROVED</span>
                  </div>
                  {scanResult.isDemo && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[10px] font-extrabold uppercase">DEMO</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs bg-white/80 p-4 rounded-xl border border-emerald-200">
                  <div><span className="block text-emerald-700/70 uppercase font-bold text-[10px]">Guest Name</span><strong>{scanResult.ticket?.customer_name || 'Valued Guest'}</strong></div>
                  <div><span className="block text-emerald-700/70 uppercase font-bold text-[10px]">Ticket ID</span><strong className="font-mono">{scanResult.ticket?.ticket_number}</strong></div>
                  <div><span className="block text-emerald-700/70 uppercase font-bold text-[10px]">Event</span><strong>{scanResult.ticket?.events?.event_name || selectedEvent?.event_name}</strong></div>
                  <div><span className="block text-emerald-700/70 uppercase font-bold text-[10px]">Category / Section</span><strong>{scanResult.ticket?.ticket_type || 'Standard'} ({scanResult.ticket?.section || 'Main'})</strong></div>
                  <div><span className="block text-emerald-700/70 uppercase font-bold text-[10px]">Seat / Row</span><strong className="font-mono">{scanResult.ticket?.seat || 'General Admission'}</strong></div>
                  <div><span className="block text-emerald-700/70 uppercase font-bold text-[10px]">Check-In Time (GST)</span><strong className="font-mono">{formatGstDateTime(scanResult.checkedInAt)}</strong></div>
                </div>
              </div>
            ) : scanResult.status === 'ALREADY_USED' ? (
              <div className="p-6 rounded-2xl bg-amber-50 border-2 border-amber-500 text-amber-950 space-y-3">
                <div className="flex items-center gap-2.5 text-amber-700 font-extrabold text-lg">
                  <AlertTriangle size={28} />
                  <span>ALREADY CHECKED IN</span>
                </div>
                <p className="text-sm font-medium">{scanResult.message}</p>
                <div className="text-xs bg-white/80 p-4 rounded-xl border border-amber-200 space-y-1 font-mono">
                  {scanResult.ticketNumber && <div>Ticket ID: <strong>{scanResult.ticketNumber}</strong></div>}
                  <div>Original Check-In: <strong>{scanResult.checkedInAt ? formatGstDateTime(scanResult.checkedInAt) : 'Previously Scanned'}</strong></div>
                  <div>Gate / Scanner: <strong>{scanResult.checkedInBy || 'Entrance Scanner'}</strong></div>
                </div>
                {canReverse && scanResult.ticketNumber && (
                  <button
                    type="button"
                    onClick={() => handleReverseCheckIn(scanResult.ticketNumber)}
                    className="px-4 py-2 bg-amber-800 text-white rounded-xl text-xs font-bold"
                  >
                    Super Admin: Reverse Check-in (Requires Reason)
                  </button>
                )}
              </div>
            ) : (
              <div className="p-6 rounded-2xl bg-red-50 border-2 border-red-500 text-red-950 space-y-3">
                <div className="flex items-center gap-2.5 text-red-700 font-extrabold text-lg">
                  <XCircle size={28} />
                  <span>ENTRY DENIED — {scanResult.status || 'INVALID'}</span>
                </div>
                <p className="text-sm font-semibold">{scanResult.message || scanResult.error || 'Invalid ticket.'}</p>
              </div>
            )}
          </div>

          {/* Recent Scan Log */}
          <div className="mt-6 pt-4 border-t border-ticket-beige/60">
            <h4 className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal/60 mb-2">
              Recent Gate Scan Activity ({checkIns.slice(0, 5).length})
            </h4>
            {checkIns.length === 0 ? (
              <p className="text-xs text-ticket-charcoal/45">No gate scans recorded in this session yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {checkIns.slice(0, 5).map((c) => (
                  <div key={c.id} className="flex items-center justify-between p-2 rounded-xl bg-ticket-ivory/60 border border-ticket-beige/50">
                    <div>
                      <span className="font-mono font-bold text-ticket-charcoal">{c.ticket_number}</span>
                      <span className="text-ticket-charcoal/60 ml-2">{c.gate} · {String(c.mode || '').toUpperCase()}</span>
                    </div>
                    <span className={`font-bold text-[10px] px-2 py-0.5 rounded-full ${
                      c.result === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                    }`}>
                      {c.result}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
