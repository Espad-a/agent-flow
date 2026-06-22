import React, { useState, useEffect, useRef, useCallback } from "react";
import { Radio, PhoneOff, Trash2, Headphones, Loader2, Clock, PhoneCall } from "lucide-react";

const BACKEND_URL = "http://localhost:3001";

type CallTwilioStatus = 'queued' | 'ringing' | 'in-progress' | 'completed' | 'busy' | 'no-answer' | 'failed' | 'canceled' | null;

interface LiveMonitorProps {
  activeCallSid: string | null;
  liveLogs: any[];
  onHangup: () => void;
  onClear: () => void;
  liveEndRef: React.RefObject<HTMLDivElement>;
}

const statusColors: Record<string, string> = {
  'queued':      'bg-slate-100 text-slate-600 border-slate-200',
  'ringing':     'bg-blue-50 text-blue-700 border-blue-200',
  'in-progress': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'completed':   'bg-slate-100 text-slate-500 border-slate-200',
  'busy':        'bg-orange-50 text-orange-700 border-orange-200',
  'no-answer':   'bg-orange-50 text-orange-700 border-orange-200',
  'failed':      'bg-red-50 text-red-700 border-red-200',
  'canceled':    'bg-slate-100 text-slate-500 border-slate-200',
};

const statusLabels: Record<string, string> = {
  'queued':      'Queued',
  'ringing':     'Ringing',
  'in-progress': 'In Progress',
  'completed':   'Completed',
  'busy':        'Busy',
  'no-answer':   'No Answer',
  'failed':      'Failed',
  'canceled':    'Canceled',
};

export const LiveMonitor: React.FC<LiveMonitorProps> = ({
  activeCallSid,
  liveLogs,
  onHangup,
  onClear,
  liveEndRef,
}) => {
  const [twilioStatus, setTwilioStatus] = useState<CallTwilioStatus>(null);
  const [callDuration, setCallDuration] = useState<string | null>(null);
  const [lastActivitySecs, setLastActivitySecs] = useState<number | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [listenLoading, setListenLoading] = useState(false);

  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activityIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isCallEnded = twilioStatus === 'completed' || twilioStatus === 'no-answer' || twilioStatus === 'busy' || twilioStatus === 'failed' || twilioStatus === 'canceled';

  const pollStatus = useCallback(async (sid: string) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/call/status/${sid}`);
      if (!res.ok) return;
      const data = await res.json();
      setTwilioStatus(data.status);
      if (data.duration && data.duration > 0) {
        const mins = Math.floor(data.duration / 60);
        const secs = data.duration % 60;
        setCallDuration(mins > 0 ? `${mins}m ${secs}s` : `${secs}s`);
      }
      // Stop polling once call is terminal
      if (['completed', 'no-answer', 'busy', 'failed', 'canceled'].includes(data.status)) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      }
    } catch (e) {
      // silently ignore network errors during polling
    }
  }, []);

  // Start/stop polling when activeCallSid changes
  useEffect(() => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    setTwilioStatus(null);
    setCallDuration(null);
    setIsListening(false);

    if (!activeCallSid) return;

    // Poll immediately then every 5s
    pollStatus(activeCallSid);
    pollIntervalRef.current = setInterval(() => pollStatus(activeCallSid), 5000);

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [activeCallSid, pollStatus]);

  // Last-activity timer — updates every second
  useEffect(() => {
    if (activityIntervalRef.current) clearInterval(activityIntervalRef.current);

    if (liveLogs.length === 0) {
      setLastActivitySecs(null);
      return;
    }

    const updateTimer = () => {
      const lastLog = liveLogs[liveLogs.length - 1];
      const lastTime = new Date(lastLog.created_at).getTime();
      const diffSecs = Math.floor((Date.now() - lastTime) / 1000);
      setLastActivitySecs(diffSecs);
    };

    updateTimer();
    activityIntervalRef.current = setInterval(updateTimer, 1000);

    return () => {
      if (activityIntervalRef.current) clearInterval(activityIntervalRef.current);
    };
  }, [liveLogs]);

  const handleListenIn = async () => {
    if (!activeCallSid || listenLoading) return;
    setListenLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/call/listen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callSid: activeCallSid }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to connect listener');
      }
      setIsListening(true);
    } catch (e: any) {
      alert(`Listen In failed: ${e.message}`);
    } finally {
      setListenLoading(false);
    }
  };

  const formatLastActivity = (secs: number): string => {
    if (secs < 60) return `${secs}s ago`;
    const mins = Math.floor(secs / 60);
    const s = secs % 60;
    return `${mins}m ${s}s ago`;
  };

  return (
    <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${activeCallSid && !isCallEnded ? 'bg-red-100 text-red-600' : 'bg-slate-100 text-slate-400'}`}>
              <Radio size={18} className={activeCallSid && twilioStatus === 'in-progress' ? 'animate-pulse' : ''} />
            </div>
            <div>
              <h2 className="font-bold text-slate-800">Live Transcript</h2>
              {activeCallSid ? (
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <p className="text-[11px] text-slate-500 font-mono">SID: {activeCallSid.slice(0, 20)}...</p>
                  {twilioStatus && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusColors[twilioStatus] || 'bg-slate-100 text-slate-500'}`}>
                      {statusLabels[twilioStatus] || twilioStatus}
                    </span>
                  )}
                  {callDuration && isCallEnded && (
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Clock size={10} /> {callDuration}
                    </span>
                  )}
                  {lastActivitySecs !== null && !isCallEnded && (
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      <Clock size={10} /> Last activity: {formatLastActivity(lastActivitySecs)}
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 mt-0.5">No active call</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Listen In button */}
            {activeCallSid && !isCallEnded && twilioStatus === 'in-progress' && (
              <button
                onClick={handleListenIn}
                disabled={listenLoading || isListening}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm border ${
                  isListening
                    ? 'bg-purple-50 border-purple-200 text-purple-700 cursor-default'
                    : 'bg-white border-purple-200 text-purple-600 hover:bg-purple-50'
                } disabled:opacity-60`}
              >
                {listenLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Headphones size={14} />
                )}
                {isListening ? 'Listening In' : listenLoading ? 'Connecting...' : 'Listen In'}
              </button>
            )}

            {activeCallSid && !isCallEnded && (
              <button
                onClick={onHangup}
                className="flex items-center gap-2 px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-bold transition-all shadow-sm"
              >
                <PhoneOff size={14} /> Hang Up
              </button>
            )}
            <button
              onClick={onClear}
              className="flex items-center gap-2 px-3 py-1.5 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg text-xs font-bold transition-all shadow-sm"
            >
              <Trash2 size={14} /> Clear
            </button>
          </div>
        </div>
      </div>

      {/* Call Ended Banner */}
      {isCallEnded && liveLogs.length > 0 && (
        <div className="px-6 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-slate-600">
            <PhoneCall size={16} className="text-slate-400" />
            <span className="text-sm font-bold">Call Ended</span>
            {callDuration && <span className="text-xs text-slate-400">· Duration: {callDuration}</span>}
          </div>
          <span className={`text-[11px] font-bold px-3 py-1 rounded-full border ${statusColors[twilioStatus!] || ''}`}>
            {statusLabels[twilioStatus!] || twilioStatus}
          </span>
        </div>
      )}

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
        {liveLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400">
            <Radio size={48} className="opacity-10 mb-4" />
            <p className="text-sm font-medium">Waiting for live call...</p>
            <p className="text-xs mt-2 text-slate-400 max-w-sm text-center">
              Dispatch a call or wait for an inbound connection. Live transcripts will appear here in real time.
            </p>
          </div>
        ) : (
          liveLogs.map((log, idx) => (
            <div key={idx} className={`flex ${log.role === 'user' ? 'justify-end' : log.role === 'system' ? 'justify-center' : 'justify-start'}`}>
              {log.role === 'system' ? (
                <div className="bg-slate-200/50 px-4 py-1.5 rounded-full border border-slate-200/60">
                  <span className="text-[11px] font-bold tracking-wide uppercase text-slate-500">{log.content}</span>
                </div>
              ) : (
                <div className={`flex flex-col ${log.role === 'user' ? 'items-end' : 'items-start'} max-w-[75%]`}>
                  <div className={`p-4 text-sm leading-relaxed shadow-sm ${log.role === 'user' ? 'bg-white border border-slate-200 text-slate-800 rounded-2xl rounded-br-sm' : 'bg-indigo-600 text-white rounded-2xl rounded-bl-sm'}`}>
                    {log.content}
                  </div>
                  <span className="text-[9px] text-slate-400 mt-1.5 px-1 font-medium">{new Date(log.created_at).toLocaleTimeString()}</span>
                </div>
              )}
            </div>
          ))
        )}
        <div ref={liveEndRef} />
      </div>
    </div>
  );
};